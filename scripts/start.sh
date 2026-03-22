#!/bin/bash

# 统一对话控制面板 v2 启动脚本

set -e

# 颜色定义
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# 获取脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo -e "${GREEN}🚀 启动控制面板 v2${NC}"
echo "项目目录: $PROJECT_DIR"

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ 未找到 Node.js，请先安装 Node.js${NC}"
    exit 1
fi

echo -e "${GREEN}✓${NC} Node.js 版本: $(node --version)"

# 检查依赖是否已安装
if [ ! -d "$PROJECT_DIR/node_modules" ]; then
    echo -e "${YELLOW}📦 安装依赖中...${NC}"
    npm install
fi

# 设置端口（可配置）
PORT=${PORT:-3000}
HOST=${HOST:-0.0.0.0}

echo -e "${GREEN}🌐 监听地址:${NC} $HOST:$PORT"
echo ""

# 启动服务
node "$PROJECT_DIR/server.js" --host "$HOST" --port "$PORT"