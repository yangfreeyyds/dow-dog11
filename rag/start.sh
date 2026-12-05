#!/usr/bin/env bash
# 一键启动 RAG 检索服务（供 admin 后台 /api/rag/* 调用）
# 用法：bash rag/start.sh [port]
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env.local ]; then
  set -a; . ./.env.local; set +a
fi

PORT="${1:-${RAG_PORT:-8799}}"
PY="./rag/.venv/Scripts/python.exe"
[ -x "$PY" ] || PY="./rag/.venv/bin/python"

echo "[rag] 启动 http://127.0.0.1:${PORT}"
exec "$PY" rag/server.py
