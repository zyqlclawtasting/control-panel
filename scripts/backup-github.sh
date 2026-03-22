#!/bin/bash

# GitHub 手动备份脚本

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "📦 开始手动备份到 GitHub..."
cd "$PROJECT_DIR"

# 使用 node 直接调用备份服务
node -e "
const GitHubBackupService = require('./services/github-backup');
const service = new GitHubBackupService('./data/config.json');
service.backup()
  .then(result => {
    console.log(result.success ? '✅ 备份成功' : '❌ 备份失败:', result.error);
    process.exit(result.success ? 0 : 1);
  })
  .catch(err => {
    console.error('❌ 备份异常:', err.message);
    process.exit(1);
  });
"