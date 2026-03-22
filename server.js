const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const cron = require('node-cron');
const axios = require('axios');
const path = require('path');
const { readJSON, writeJSON } = require('./services/utils');
const GitHubBackupService = require('./services/github-backup');
const TaskMonitorService = require('./services/task-monitor');
const FeishuNotifier = require('./services/feishu-notifier');

const app = express();
const server = http.createServer(app);

// 中间件
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// 数据文件路径
const DATA_DIR = path.join(__dirname, 'data');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');
const AGENTS_FILE = path.join(DATA_DIR, 'agents-state.json');
const CONVERSATIONS_FILE = path.join(DATA_DIR, 'conversations.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

// WebSocket 客户端列表
const wsClients = new Set();

// 辅助函数：广播消息到所有 WebSocket 客户端
function broadcast(message) {
  const msg = JSON.stringify(message);
  wsClients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  });
}

// WebSocket 服务器
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  console.log('WebSocket 客户端已连接');
  wsClients.add(ws);

  // 发送初始状态
  const tasks = readJSON(TASKS_FILE);
  const agents = readJSON(AGENTS_FILE);
  const conversations = readJSON(CONVERSATIONS_FILE);

  ws.send(JSON.stringify({
    type: 'initial',
    data: { tasks, agents, conversations }
  }));

  ws.on('close', () => {
    console.log('WebSocket 客户端已断开');
    wsClients.delete(ws);
  });

  ws.on('error', (error) => {
    console.error('WebSocket 错误:', error);
  });
});

// 广播更新 helper
function broadcastUpdate(type, data) {
  broadcast({ type, data, timestamp: new Date().toISOString() });
}

// ============ API 路由 ============

// GET /api/tasks - 获取任务列表（支持状态筛选）
app.get('/api/tasks', (req, res) => {
  const { status } = req.query;
  const tasksData = readJSON(TASKS_FILE) || { tasks: [] };

  let tasks = tasksData.tasks;
  if (status) {
    tasks = tasks.filter(task => task.status === status);
  }

  res.json({ success: true, data: tasks });
});

// POST /api/tasks - 创建新任务
app.post('/api/tasks', (req, res) => {
  const { title, description, assignee, subtasks } = req.body;

  if (!title) {
    return res.status(400).json({ success: false, error: '任务标题不能为空' });
  }

  const tasksData = readJSON(TASKS_FILE) || { tasks: [], version: '1.0', lastUpdated: new Date().toISOString() };

  const newTask = {
    id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    title,
    description: description || '',
    status: 'pending',
    assignee: assignee || 'unassigned',
    subtasks: subtasks || [],
    progress: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  tasksData.tasks.push(newTask);
  tasksData.lastUpdated = new Date().toISOString();

  if (writeJSON(TASKS_FILE, tasksData)) {
    broadcastUpdate('task_created', newTask);
    res.json({ success: true, data: newTask });
  } else {
    res.status(500).json({ success: false, error: '保存任务失败' });
  }
});

// PATCH /api/tasks/:id - 更新任务
app.patch('/api/tasks/:id', (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  const tasksData = readJSON(TASKS_FILE);
  if (!tasksData) {
    return res.status(500).json({ success: false, error: '数据文件不存在' });
  }

  const taskIndex = tasksData.tasks.findIndex(t => t.id === id);
  if (taskIndex === -1) {
    return res.status(404).json({ success: false, error: '任务不存在' });
  }

  // 更新任务字段
  tasksData.tasks[taskIndex] = {
    ...tasksData.tasks[taskIndex],
    ...updates,
    updatedAt: new Date().toISOString()
  };

  // 自动计算进度
  if (tasksData.tasks[taskIndex].subtasks && tasksData.tasks[taskIndex].subtasks.length > 0) {
    const completed = tasksData.tasks[taskIndex].subtasks.filter(st => st.completed).length;
    tasksData.tasks[taskIndex].progress = Math.round((completed / tasksData.tasks[taskIndex].subtasks.length) * 100);
  }

  tasksData.lastUpdated = new Date().toISOString();

  if (writeJSON(TASKS_FILE, tasksData)) {
    broadcastUpdate('task_updated', tasksData.tasks[taskIndex]);
    res.json({ success: true, data: tasksData.tasks[taskIndex] });
  } else {
    res.status(500).json({ success: false, error: '保存失败' });
  }
});

// DELETE /api/tasks/:id - 删除任务
app.delete('/api/tasks/:id', (req, res) => {
  const { id } = req.params;

  const tasksData = readJSON(TASKS_FILE);
  if (!tasksData) {
    return res.status(500).json({ success: false, error: '数据文件不存在' });
  }

  const taskIndex = tasksData.tasks.findIndex(t => t.id === id);
  if (taskIndex === -1) {
    return res.status(404).json({ success: false, error: '任务不存在' });
  }

  const deletedTask = tasksData.tasks.splice(taskIndex, 1)[0];
  tasksData.lastUpdated = new Date().toISOString();

  if (writeJSON(TASKS_FILE, tasksData)) {
    broadcastUpdate('task_deleted', deletedTask);
    res.json({ success: true, data: deletedTask });
  } else {
    res.status(500).json({ success: false, error: '删除失败' });
  }
});

// POST /api/chat - 统一对话接口
app.post('/api/chat', async (req, res) => {
  const { agent = 'xiao', message, history = [] } = req.body;

  if (!message) {
    return res.status(400).json({ success: false, error: '消息不能为空' });
  }

  // 更新 Agent 状态
  const agentsData = readJSON(AGENTS_FILE) || { agents: {}, version: '1.0' };
  if (agentsData.agents[agent]) {
    agentsData.agents[agent].status = 'busy';
    agentsData.agents[agent].lastActive = new Date().toISOString();
    writeJSON(AGENTS_FILE, agentsData);
  }

  // 保存对话历史
  const convData = readJSON(CONVERSATIONS_FILE) || { conversations: [], version: '1.0' };
  const conversation = {
    id: `conv_${Date.now()}`,
    agent,
    message,
    history,
    timestamp: new Date().toISOString()
  };
  convData.conversations.push(conversation);
  convData.lastUpdated = new Date().toISOString();
  writeJSON(CONVERSATIONS_FILE, convData);

  // 调用对应 Agent
  let response = '';
  try {
    response = await callAgent(agent, message, history);
  } catch (error) {
    response = `调用 Agent 失败: ${error.message}`;
  } finally {
    // 恢复 Agent 状态
    if (agentsData.agents[agent]) {
      agentsData.agents[agent].status = 'idle';
      agentsData.agents[agent].lastActive = new Date().toISOString();
      writeJSON(AGENTS_FILE, agentsData);
      broadcastUpdate('agent_status_changed', agentsData.agents[agent]);
    }
  }

  res.json({
    success: true,
    data: {
      response,
      agent,
      timestamp: new Date().toISOString()
    }
  });
});

// 调用 Agent 的逻辑
async function callAgent(agent, message, history) {
  // Shell 模式直接执行
  if (agent === 'shell') {
    return await executeShellCommand(message);
  }

  const config = readJSON(CONFIG_FILE);
  const agentConfig = config?.agents?.[agent];

  if (!agentConfig) {
    return `未知的 Agent: ${agent}`;
  }

  // 调用 CLI 工具
  const { cli } = agentConfig;
  return await executeCLI(cli, message);
}

// 执行 shell 命令（使用 spawn 替代 exec 以避免 proot 兼容问题）
function executeShellCommand(command) {
  const { spawn } = require('child_process');
  return new Promise((resolve) => {
    const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
    const args = process.platform === 'win32' ? ['/c', command] : ['-c', command];

    const proc = spawn(shell, args, {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(stdout || stderr || '命令执行成功（无输出）');
      } else {
        resolve(`命令执行失败 (退出码 ${code}): ${stderr || stdout}`);
      }
    });

    proc.on('error', (err) => {
      resolve(`启动命令失败: ${err.message}`);
    });

    // 超时处理
    setTimeout(() => {
      proc.kill('SIGTERM');
      resolve('命令执行超时（30秒）');
    }, 30000);
  });
}

// 执行 CLI 命令
async function executeCLI(cli, message) {
  const { spawn } = require('child_process');

  return new Promise((resolve) => {
    const process = spawn(cli, ['-c', message], {
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    process.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    process.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    process.on('close', (code) => {
      if (code === 0) {
        resolve(stdout || stderr || 'Agent 已响应（无输出）');
      } else {
        resolve(`Agent 返回错误码 ${code}: ${stderr || stdout}`);
      }
    });

    process.on('error', (err) => {
      resolve(`启动 Agent 失败: ${err.message}`);
    });

    // 设置超时
    setTimeout(() => {
      process.kill('SIGTERM');
      resolve('Agent 响应超时（30秒）');
    }, 30000);
  });
}

// GET /api/status - 获取 Agent 状态
app.get('/api/status', (req, res) => {
  const agentsData = readJSON(AGENTS_FILE) || { agents: {} };
  const tasksData = readJSON(TASKS_FILE) || { tasks: [] };

  const stats = {
    totalTasks: tasksData.tasks.length,
    pendingTasks: tasksData.tasks.filter(t => t.status === 'pending').length,
    inProgressTasks: tasksData.tasks.filter(t => t.status === 'in-progress').length,
    completedTasks: tasksData.tasks.filter(t => t.status === 'completed').length,
    agents: agentsData.agents
  };

  res.json({ success: true, data: stats });
});

// POST /api/command - 发送命令行指令
app.post('/api/command', async (req, res) => {
  const { command } = req.body;

  if (!command) {
    return res.status(400).json({ success: false, error: '命令不能为空' });
  }

  try {
    const result = await executeShellCommand(command);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============ 定时任务 ============

// GitHub 备份
async function backupToGitHub() {
  console.log('开始 GitHub 备份...');
  const backupService = new GitHubBackupService(CONFIG_FILE);
  const result = await backupService.backup();

  if (result.success) {
    broadcastUpdate('backup_completed', { timestamp: new Date().toISOString() });
    if (result.message !== '无变更') {
      sendFeishuNotification('📦 GitHub 备份完成', result.message);
    }
  } else {
    sendFeishuNotification('❌ GitHub 备份失败', result.error);
  }
}

// 每小时检查任务进度
async function checkTaskProgress() {
  console.log('检查任务进度...');
  const monitorService = new TaskMonitorService();

  const overdueResult = await monitorService.checkOverdueTasks();
  const stuckResult = await monitorService.checkStuckTasks();

  if (overdueResult.overdue > 0 || stuckResult.stuck > 0) {
    // 调用 AgentC 验证
    const issues = [];
    if (overdueResult.overdue > 0) issues.push(`${overdueResult.overdue} 个超时任务`);
    if (stuckResult.stuck > 0) issues.push(`${stuckResult.stuck} 个卡住的任务`);

    try {
      await callAgent('agentc', `请验证以下问题:\n${issues.join('\n')}\n\n任务列表:\n${[...overdueResult.tasks, ...stuckResult.tasks].map(t => `- ${t.id}: ${t.title} (状态: ${t.status})`).slice(0, 10).join('\n')}`, []);
    } catch (error) {
      console.error('AgentC 验证失败:', error.message);
    }

    sendFeishuNotification('⚠️ 任务异常提醒', `发现 ${issues.join('，')}，AgentC 已介入验证`);
  }

  const stats = monitorService.getStats();
  broadcastUpdate('progress_check', {
    ...stats,
    timestamp: new Date().toISOString()
  });
}

// 飞书通知
async function sendFeishuNotification(title, content) {
  const notifier = new FeishuNotifier(CONFIG_FILE);
  await notifier.send(title, content);
}

// 注册定时任务
cron.schedule('0 2 * * *', () => {
  console.log('⏰ 触发每日 GitHub 备份');
  backupToGitHub();
});

cron.schedule('0 * * * *', () => {
  console.log('⏰ 触发每小时任务检查');
  checkTaskProgress();
});

// ============ 启动服务器 ============

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  console.log(`\n🎉 控制面板 v2 已启动`);
  console.log(`📍 地址: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`🔄 WebSocket: ws://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`\n📊 定时任务:`);
  console.log(`   - 每日 02:00 GitHub 备份`);
  console.log(`   - 每小时检查任务进度`);
  console.log('');
});

// Graceful shutdown
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

function gracefulShutdown() {
  console.log('\n🛑 正在关闭服务器...');

  // 保存所有状态
  console.log('💾 保存状态...');
  broadcastUpdate('shutdown', { reason: 'server_shutdown' });

  setTimeout(() => {
    wss.clients.forEach(client => client.close());
    server.close(() => {
      console.log('✅ 服务器已关闭');
      process.exit(0);
    });
  }, 1000);
}