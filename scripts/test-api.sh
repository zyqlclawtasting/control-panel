#!/bin/bash

# API 测试脚本

BASE_URL=${1:-http://localhost:3000}

echo "🧪 测试 API: $BASE_URL"
echo ""

# 测试获取任务列表
echo "1️⃣  GET /api/tasks"
curl -s "$BASE_URL/api/tasks" | jq . 2>/dev/null || curl -s "$BASE_URL/api/tasks"
echo ""
echo ""

# 测试获取状态
echo "2️⃣  GET /api/status"
curl -s "$BASE_URL/api/status" | jq . 2>/dev/null || curl -s "$BASE_URL/api/status"
echo ""
echo ""

# 测试创建任务
echo "3️⃣  POST /api/tasks"
curl -s -X POST "$BASE_URL/api/tasks" \
  -H "Content-Type: application/json" \
  -d '{"title":"测试任务","description":"这是一个测试","assignee":"xiao","subtasks":[{"id":"sub_1","title":"子任务1","completed":false},{"id":"sub_2","title":"子任务2","completed":true}]}' | jq . 2>/dev/null
echo ""
echo ""

# 测试对话接口
echo "4️⃣  POST /api/chat (shell agent)"
curl -s -X POST "$BASE_URL/api/chat" \
  -H "Content-Type: application/json" \
  -d '{"agent":"shell","message":"echo Hello from shell!"}' | jq . 2>/dev/null
echo ""
echo ""

echo "✅ 测试完成"