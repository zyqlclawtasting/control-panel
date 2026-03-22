const axios = require('axios');
const fs = require('fs');
const path = require('path');

class FeishuNotifier {
  constructor(configPath) {
    this.configPath = configPath;
  }

  readConfig() {
    try {
      if (!fs.existsSync(this.configPath)) return null;
      const content = fs.readFileSync(this.configPath, 'utf8');
      return JSON.parse(content);
    } catch (error) {
      console.error('读取配置失败:', error.message);
      return null;
    }
  }

  isEnabled() {
    const config = this.readConfig();
    return config?.feishu?.enabled && !!config.feishu.webhookUrl;
  }

  getWebhookUrl() {
    const config = this.readConfig();
    return config?.feishu?.webhookUrl || '';
  }

  async send(title, content) {
    if (!this.isEnabled()) {
      console.log('飞书通知未启用，跳过发送');
      return { success: false, message: '未启用' };
    }

    const webhookUrl = this.getWebhookUrl();
    if (!webhookUrl) {
      console.warn('飞书 webhook URL 未配置');
      return { success: false, message: '未配置 webhook' };
    }

    const message = {
      msg_type: "interactive",
      card: {
        header: {
          title: {
            content: title,
            tag: "plain_text"
          },
          template: "blue"
        },
        sections: [{
          text: {
            content: `**时间**: ${new Date().toLocaleString('zh-CN')}\n\n${content}`,
            tag: "lark_md"
          }
        }],
        footer: {
          elements: [{
            tag: "div",
            text: {
              content: "🤖 由统一对话控制面板自动发送",
              tag: "plain_text"
            }
          }]
        }
      }
    };

    try {
      const response = await axios.post(webhookUrl, message, {
        timeout: 10000,
        headers: { 'Content-Type': 'application/json' }
      });

      if (response.status === 200) {
        console.log('✅ 飞书通知已发送');
        return { success: true, message: '已发送' };
      } else {
        console.error('飞书通知失败:', response.status, response.data);
        return { success: false, message: `HTTP ${response.status}` };
      }
    } catch (error) {
      console.error('飞书通知请求失败:', error.message);
      return { success: false, message: error.message };
    }
  }

  async sendBackupResult(success, message) {
    const title = success ? '📦 GitHub 备份完成' : '❌ GitHub 备份失败';
    await this.send(title, message);
  }

  async sendTaskCheckResult(overdue, stuck) {
    let content = '';
    if (overdue > 0) {
      content += `⚠️ **发现 ${overdue} 个超时任务**\n\n`;
    }
    if (stuck > 0) {
      content += `⏰ **发现 ${stuck} 个卡住的任务**\n\n`;
    }
    if (!content) {
      content = '✅ 所有任务状态正常';
    }

    await this.send('📋 任务状态检查', content);
  }
}

module.exports = FeishuNotifier;