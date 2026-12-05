"""
RAG 知识库 HTTP 服务（供 admin 后台调用）

接口：
  GET  /health              引擎与模型配置状态、索引规模
  POST /search              纯向量/图谱检索，不调用生成模型（快、便宜、可溯源）
  POST /ask                 检索 + 生成，带引用
  POST /reindex             重新导出 knowledge.json 并入库（可指定表 / 是否清空）

只用标准库 http.server + asyncio，无额外 Web 框架依赖。
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from engine import (  # noqa: E402
    API_KEY, BASE_URL, CHAT_MODEL, EMBED_DIM, EMBED_MODEL, RAG_DIR, ROOT,
    WORKING_DIR, configured, engine,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("rag.server")

PORT = int(os.environ.get("RAG_PORT") or 8799)
HOST = os.environ.get("RAG_HOST") or "127.0.0.1"

LOOP = asyncio.new_event_loop()
_ENGINE_ERROR: str | None = None


def run_loop() -> None:
    asyncio.set_event_loop(LOOP)
    LOOP.run_forever()


threading.Thread(target=run_loop, daemon=True, name="rag-loop").start()


def call(coro, timeout: float = 120.0):
    return asyncio.run_coroutine_threadsafe(coro, LOOP).result(timeout=timeout)


# ------------------------------ 索引重建 ------------------------------
REINDEX_LOCK = threading.Lock()
REINDEX_STATE = {"running": False, "startedAt": 0, "finishedAt": 0, "log": [], "error": None}


def reindex_sync(only: str | None, reset: bool) -> None:
    with REINDEX_LOCK:
        REINDEX_STATE.update(running=True, startedAt=time.time(), finishedAt=0, error=None, log=[])
        try:
            env = dict(os.environ)
            cmd = [sys.executable, str(RAG_DIR / "ingest.py")]
            if only:
                cmd += ["--only", only]
            if reset:
                cmd += ["--reset"]
            proc = subprocess.run(cmd, capture_output=True, text=True, env=env,
                                  cwd=str(ROOT), encoding="utf-8", errors="replace")
            REINDEX_STATE["log"] = (proc.stdout or "").splitlines()[-40:] + (proc.stderr or "").splitlines()[-20:]
            if proc.returncode != 0:
                REINDEX_STATE["error"] = f"入库进程退出码 {proc.returncode}"
        except Exception as e:  # noqa: BLE001
            REINDEX_STATE["error"] = str(e)
        finally:
            REINDEX_STATE.update(running=False, finishedAt=time.time())
            # 引擎缓存的句柄可能已失效（--reset 删了目录），下次请求重新初始化
            if reset:
                try:
                    call(engine.close(), timeout=30)
                except Exception:  # noqa: BLE001
                    pass


# ------------------------------ HTTP ------------------------------
class Handler(BaseHTTPRequestHandler):
    server_version = "yadea-rag/1.0"

    def log_message(self, fmt, *args):  # 降噪
        logger.info("%s - %s", self.address_string(), fmt % args)

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if not n:
            return {}
        try:
            return json.loads(self.rfile.read(n).decode("utf-8"))
        except Exception:  # noqa: BLE001
            return {}

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):  # noqa: N802
        path = self.path.split("?")[0]
        if path != "/health":
            return self._send(404, {"ok": False, "message": "not found"})
        if not configured():
            return self._send(200, {"ok": True, "ready": False,
                                    "message": "未配置 YADEA_API_KEY，向量引擎不可用"})
        try:
            stats = call(engine.stats(), timeout=60)
            return self._send(200, {
                "ok": True, "ready": True, "service": "yadea-rag",
                "framework": "RAG-Anything + LightRAG",
                "embedding": {"model": EMBED_MODEL, "dim": EMBED_DIM, "baseUrl": BASE_URL},
                "chat": {"model": CHAT_MODEL},
                "index": stats,
                "reindex": {k: v for k, v in REINDEX_STATE.items() if k != "log"},
            })
        except Exception as e:  # noqa: BLE001
            return self._send(500, {"ok": False, "ready": False, "message": str(e)})

    def do_POST(self):  # noqa: N802
        path = self.path.split("?")[0]
        body = self._body()

        if path == "/reindex":
            if REINDEX_STATE["running"]:
                return self._send(409, {"ok": False, "message": "正在重建索引，请稍候"})
            only = body.get("only") or None
            reset = bool(body.get("reset"))
            threading.Thread(target=reindex_sync, args=(only, reset), daemon=True).start()
            return self._send(202, {"ok": True, "message": "已开始重建索引", "only": only, "reset": reset})

        if path not in ("/search", "/ask"):
            return self._send(404, {"ok": False, "message": "not found"})
        if not configured():
            return self._send(503, {"ok": False, "message": "未配置 YADEA_API_KEY，向量引擎不可用"})

        q = str(body.get("query") or "").strip()
        if not q:
            return self._send(400, {"ok": False, "message": "缺少 query"})
        mode = str(body.get("mode") or "hybrid")
        if mode not in ("naive", "local", "global", "hybrid", "mix"):
            mode = "hybrid"
        top_k = max(1, min(20, int(body.get("topK") or 8)))

        t0 = time.time()
        try:
            if path == "/search":
                data = call(engine.search(q, mode=mode, top_k=top_k), timeout=90)
                return self._send(200, {"ok": True, "query": q, "mode": mode,
                                        "ms": int((time.time() - t0) * 1000), "data": data})
            answer = call(engine.ask(q, mode=mode, top_k=top_k), timeout=180)
            return self._send(200, {"ok": True, "query": q, "mode": mode,
                                    "ms": int((time.time() - t0) * 1000), "answer": answer})
        except Exception as e:  # noqa: BLE001
            logger.exception("请求处理失败：%s", path)
            return self._send(500, {"ok": False, "message": str(e)})


def main() -> None:
    if not configured():
        logger.warning("未配置 YADEA_API_KEY：服务会启动，但检索接口返回 503")
    logger.info("RAG 服务启动 http://%s:%s  索引目录=%s", HOST, PORT, WORKING_DIR)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
