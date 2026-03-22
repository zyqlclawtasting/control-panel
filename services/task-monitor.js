const readJSON = require('../server').readJSON || function(filePath) {
  const fs = require('fs');
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content);
  } catch (error) {
    console.error(`读取文件失败: ${filePath}`, error);
    return null;
  }
};

class TaskMonitorService {
  constructor() {
    this.dataDir = path.join(__dirname, '../data');
  }

  async checkOverdueTasks() {
    const tasksData = readJSON(path.join(this.dataDir, 'tasks.json'));
    if (!tasksData) return { overdue: 0, tasks: [] };

    const now = new Date();
    const overdueTasks = tasksData.tasks.filter(task => {
      if (task.status === 'completed' || task.status === 'cancelled') return false;
      if (!task.deadline) return false;
      const deadline = new Date(task.deadline);
      return now > deadline;
    });

    console.log(`发现 ${overdueTasks.length} 个超时任务`);
    return {
      overdue: overdueTasks.length,
      tasks: overdueTasks
    };
  }

  async checkStuckTasks(timeoutHours = 24) {
    const tasksData = readJSON(path.join(this.dataDir, 'tasks.json'));
    if (!tasksData) return { stuck: 0, tasks: [] };

    const now = new Date();
    const timeoutMs = timeoutHours * 60 * 60 * 1000;

    const stuckTasks = tasksData.tasks.filter(task => {
      if (task.status === 'completed' || task.status === 'cancelled') return false;
      if (!task.updatedAt) return false;
      const lastUpdate = new Date(task.updatedAt);
      return (now - lastUpdate) > timeoutMs;
    });

    console.log(`发现 ${stuckTasks.length} 个长时间未更新任务`);
    return {
      stuck: stuckTasks.length,
      tasks: stuckTasks
    };
  }

  getStats() {
    const tasksData = readJSON(path.join(this.dataDir, 'tasks.json'));
    if (!tasksData) {
      return { total: 0, pending: 0, inProgress: 0, completed: 0, cancelled: 0 };
    }

    return {
      total: tasksData.tasks.length,
      pending: tasksData.tasks.filter(t => t.status === 'pending').length,
      inProgress: tasksData.tasks.filter(t => t.status === 'in-progress').length,
      completed: tasksData.tasks.filter(t => t.status === 'completed').length,
      cancelled: tasksData.tasks.filter(t => t.status === 'cancelled').length
    };
  }

  generateReport() {
    const stats = this.getStats();
    const now = new Date().toLocaleString('zh-CN');

    let report = `📊 任务状态报告\n`;
    report += `生成时间: ${now}\n\n`;
    report += `总计: ${stats.total} 个任务\n`;
    report += `- 待处理: ${stats.pending}\n`;
    report += `- 进行中: ${stats.inProgress}\n`;
    report += `- 已完成: ${stats.completed}\n`;
    report += `- 已取消: ${stats.cancelled}\n`;

    return report;
  }
}

module.exports = TaskMonitorService;