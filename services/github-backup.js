const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

class GitHubBackupService {
  constructor(configPath) {
    this.configPath = configPath;
    this.projectDir = path.join(__dirname, '..');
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

  async backup() {
    const config = this.readConfig();
    if (!config?.github?.token) {
      console.warn('GitHub token 未配置，跳过备份');
      return { success: false, error: '未配置 GitHub token' };
    }

    const { repo, token, email, backup } = config.github;
    console.log(`开始备份到 GitHub: ${repo}`);

    // 设置 git 配置
    await this.runGitCommand(['git', 'config', 'user.email', email]);
    await this.runGitCommand(['git', 'config', 'user.name', 'ClawPhone']);

    // 设置远程仓库（如果尚未设置）
    const remoteUrl = `https://${token}@github.com/${repo}.git`;
    const remotes = await this.runGitCommand(['git', 'remote', 'get-url', 'origin'], true);
    if (!remotes) {
      await this.runGitCommand(['git', 'remote', 'add', 'origin', remoteUrl]);
    } else if (!remotes.includes(token)) {
      await this.runGitCommand(['git', 'remote', 'set-url', 'origin', remoteUrl]);
    }

    // 拉取最新代码（避免冲突）
    const branch = backup.branch || 'main';
    await this.runGitCommand(['git', 'pull', 'origin', branch]);

    // 添加所有变更
    await this.runGitCommand(['git', 'add', '.']);

    // 提交
    const commitMessage = `自动备份 ${new Date().toLocaleString('zh-CN')}`;
    const commitResult = await this.runGitCommand(['git', 'commit', '-m', commitMessage, '--author', `ClawPhone <${email}>`]);

    // 如果无变更，commit 会失败，这是正常的
    if (commitResult && commitResult.includes('nothing to commit')) {
      console.log('无变更，跳过提交');
      return { success: true, message: '无变更' };
    }

    // 推送
    await this.runGitCommand(['git', 'push', 'origin', branch]);

    console.log('GitHub 备份完成');
    return { success: true, message: '备份成功' };
  }

  runGitCommand(args, ignoreError = false) {
    return new Promise((resolve, reject) => {
      const proc = spawn('git', args, {
        cwd: this.projectDir,
        stdio: 'pipe'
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
          resolve(stdout.trim() || stderr.trim());
        } else {
          if (ignoreError) {
            resolve(null);
          } else {
            reject(new Error(`Git 命令失败: ${args.join(' ')}\n${stderr}`));
          }
        }
      });

      proc.on('error', (err) => {
        reject(err);
      });
    });
  }
}

module.exports = GitHubBackupService;