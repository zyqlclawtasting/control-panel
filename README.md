# 统一对话控制面板 v2

一个功能完整的任务管理与 Agent 对话控制面板，支持实时 WebSocket 更新、GitHub 自动备份和飞书通知。

![version](https://img.shields.io/badge/version-2.0.0-blue)
![node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)

## 特性

- **任务管理**: 创建、编辑、删除任务，支持子任务拆分和进度追踪
- **Agent 对话**: 统一接口对接小跃、AgentK(kimi)、AgentC(cursor) 和 Shell
- **实时更新**: WebSocket 推送任务状态、Agent 状态变化
- **自动备份**: 每日 02:00 自动备份代码到 GitHub
- **智能监控**: 每小时检查超时/卡住的任务，自动触发 AgentC 验证
- **飞书通知**: 关键事件自动推送通知（需配置 webhook）
- **Graceful Shutdown**: 平滑关闭，状态持久化

## 目录结构

```
control-panel-v2/
├── server.js              # 主服务器文件
├── package.json           # 依赖配置
├── data/                  # 数据文件
│   ├── tasks.json         # 任务列表
│   ├── agents-state.json  # Agent 状态
│   ├── conversations.json # 对话历史
│   └── config.json        # 配置文件（GitHub、飞书等）
├── services/              # 业务服务模块
│   ├── github-backup.js   # GitHub 备份服务
│   ├── task-monitor.js    # 任务监控服务
│   └── feishu-notifier.js # 飞书通知服务
├── scripts/               # 脚本
│   ├── start.sh           # 启动脚本
│   └── backup-github.sh   # 手动备份脚本
└── public/                # 前端文件
    └── index.html         # 单页面应用（HTMX + Alpine.js + TailwindCSS）
```

## 快速开始

### 1. 安装依赖

```bash
cd /root/.openclaw/workspace/projects/control-panel-v2
npm install
```

### 2. 配置文件

编辑 `data/config.json`:

```json
{
  "version": "1.0",
  "github": {
    "repo": "你的用户名/仓库名",
    "token": "github_pat_xxx",
    "email": "your-email@example.com",
    "backup": {
      "schedule": "0 2 * * *",
      "branch": "main"
    }
  },
  "feishu": {
    "webhookUrl": "https://open.feishu.cn/open-apis/bot/v2/hook/xxx",
    "enabled": true
  },
  "server": {
    "port": 3000,
    "host": "0.0.0.0"
  },
  "agents": {
    "agentk": {
      "type": "kimi",
      "cli": "kimi"
    },
    "agentc": {
      "type": "cursor",
      "cli": "cursor"
    }
  }
}
```

### 3. 启动服务

```bash
# 使用启动脚本
./scripts/start.sh

# 或直接使用 node
PORT=3000 node server.js
```

访问: http://localhost:3000

## API 接口

### 任务管理

| 方法 | 路径 | 描述 |
|------|------|------|
| GET | `/api/tasks` | 获取任务列表（支持 `?status=pending` 筛选） |
| POST | `/api/tasks` | 创建新任务 |
| PATCH | `/api/tasks/:id` | 更新任务（状态、进度等） |
| DELETE | `/api/tasks/:id` | 删除任务 |

### 对话控制

| 方法 | 路径 | 描述 |
|------|------|------|
| POST | `/api/chat` | 发送消息给指定 Agent（参数: `agent`, `message`, `history`） |
| POST | `/api/command` | 执行 shell 命令 |

### 系统状态

| 方法 | 路径 | 描述 |
|------|------|------|
| GET | `/api/status` | 获取 Agent 状态和任务统计 |

### WebSocket

连接: `ws://localhost:3000`

推送消息类型:
- `initial`: 初始数据
- `task_created`: 任务创建
- `task_updated`: 任务更新
- `task_deleted`: 任务删除
- `agent_status_changed`: Agent 状态变化
- `backup_completed`: 备份完成
- `progress_check`: 进度检查
- `shutdown`: 服务器关闭

## 配置说明

### GitHub 备份

1. 生成 Personal Access Token (classic) 或 GitHub App Token
   - 权限: `repo` (读写仓库)
2. 配置 `data/config.json`:
   - `repo`: `用户名/仓库名`
   - `token`: 你的 token
   - `email`: 提交邮箱
   - `backup.branch`: 备份分支（默认 main）

自动备份每日 02:00 执行，可通过 `scripts/backup-github.sh` 手动触发。

### 飞书通知

1. 在飞书创建机器人，获取 Webhook URL
2. 在 `data/config.json` 中配置:
```json
"feishu": {
  "webhookUrl": "https://open.feishu.cn/...",
  "enabled": true
}
```

通知触发时机:
- GitHub 备份完成/失败
- 发现超时或卡住的任务

### Agent 集成

**AgentK (kimi)**:
- 确保 `kimi` CLI 已安装并可执行
- 配置: `"agentk": { "cli": "kimi" }`

**AgentC (cursor)**:
- 确保 `cursor` CLI 已安装并可执行
- 配置: `"agentc": { "cli": "cursor" }`

**Shell 模式**:
- 直接执行 shell 命令（30秒超时）
- 选择 agent: "shell"

## 环境变量

- `PORT`: 服务器端口（默认 3000）
- `HOST`: 监听地址（默认 0.0.0.0）

## 部署

### 使用 systemd

创建 `/etc/systemd/system/control-panel-v2.service`:

```ini
[Unit]
Description=统一对话控制面板 v2
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/root/.openclaw/workspace/projects/control-panel-v2
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=10
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable control-panel-v2
sudo systemctl start control-panel-v2
sudo systemctl status control-panel-v2
```

### 使用 Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3000
CMD ["node", "server.js"]
```

## 前端技术栈

- **TailwindCSS**: 原子化 CSS
- **Alpine.js**: 响应式状态管理
- **HTMX**: 声明式 AJAX 和 WebSocket
- 无构建步骤，CDN 加载，开箱即用

## 数据持久化

所有数据存储在 `data/` 目录:
- `tasks.json`: 任务数据
- `agents-state.json`: Agent 状态
- `conversations.json`: 对话记录
- `config.json`: 配置

定期备份建议:
- 将 `data/` 目录纳入 GitHub 备份
- 或配置独立的数据库（后续版本）

## 安全建议

1. **访问控制**: 当前无认证，生产环境请添加 Nginx 反向代理 + Basic Auth
2. **HTTPS**: 使用 Nginx/Traefik 配置 SSL 证书
3. **CORS**: 默认允许所有，生产环境限制 origin
4. **命令执行**: Shell 模式有风险，限制可用用户或使用 sudoers

## 故障排除

### WebSocket 连接失败
- 检查防火墙是否开放端口
- 确保使用 ws:// 或 wss:// 协议

### GitHub 备份失败
- 验证 token 权限和仓库 URL
- 检查本地 git 配置: `git remote -v`
- 查看服务器日志

### Agent 无响应
- 确认 CLI 工具已安装: `which kimi` / `which cursor`
- 检查是否能正常登录和交互
- 超时 30 秒，长任务建议异步处理

## 许可证

MIT

## 贡献

欢迎提交 Issue 和 PR！

---

🦐 Built with ❤️ by 蹦蹦虾 & OpenClaw