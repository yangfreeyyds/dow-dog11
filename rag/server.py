"""
RAG 知识库 HTTP 服务（供 admin 后台调用）

接口：
  GET  /health              引擎与模型配置状态、索引规模
  POST /search              纯向量/图谱检索，不调用生成模型（快、便宜、可溯源）
  POST /ask                 检索 + 生成，带引用
  POST /reindex             重新导出 knowledge.json 并入库（可指定表 / 是否清空）

  文档 → 问答对：
  GET  /docs                已解析文档列表
  POST /docs/parse          解析 rag/docs 下的文档（后台任务）
  POST /qa/generate         从文档分块生成问答对（后台任务）
  GET  /qa/status           解析 / 生成任务状态
  GET  /qa/pairs            问答对列表（可按状态筛选）
  POST /qa/review           审核：approve / reject / delete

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
from typing import Any
from urllib.parse import unquote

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


async def _reindex_job(only: str | None, reset: bool) -> dict:
    """进程内重新入库（不再派生 python 子进程：服务进程里派生不稳定，实测会静默退出码 5）。"""
    import shutil

    import ingest
    from engine import WORKING_DIR, engine as eng

    if reset:
        await eng.close()
        if WORKING_DIR.exists():
            shutil.rmtree(WORKING_DIR, ignore_errors=True)
    return await ingest.run(only=only, reset=False)


def reindex_sync(only: str | None, reset: bool) -> None:
    with REINDEX_LOCK:
        REINDEX_STATE.update(running=True, startedAt=time.time(), finishedAt=0, error=None, log=[])
        try:
            env = dict(os.environ)
            # 先重新导出知识库（云端优先），否则入库的还是旧的 knowledge.json，
            # 刚发布的问答对 / 门店补的资料不会进向量库。
            export = subprocess.run(["node", str(RAG_DIR / "export_knowledge.mjs")],
                                    capture_output=True, text=True, env=env,
                                    cwd=str(ROOT), encoding="utf-8", errors="replace")
            log = [ln for ln in (export.stdout or "").splitlines() if ln.strip()][-12:]
            if export.returncode != 0:
                REINDEX_STATE["error"] = f"导出知识库失败（退出码 {export.returncode}），本次入库用的是旧 knowledge.json"
                log += [ln for ln in (export.stderr or "").splitlines() if ln.strip()][-10:]
            res = call(_reindex_job(only, reset), timeout=7200)
            REINDEX_STATE["log"] = log + [f"入库 {res.get('inserted')} 条：{res.get('tables')}"]
            if not REINDEX_STATE["error"]:
                REINDEX_STATE["stats"] = res.get("stats")
        except Exception as e:  # noqa: BLE001
            REINDEX_STATE["error"] = str(e)
        finally:
            REINDEX_STATE.update(running=False, finishedAt=time.time())


# ------------------------------ 文档解析 / 问答对生成 ------------------------------
DOCS_DIR = RAG_DIR / "docs"
PARSED_DIR = RAG_DIR / "parsed"
INDEX_FILE = PARSED_DIR / "index.json"
PAIRS_FILE = RAG_DIR / "qa_pairs.json"

DOC_LOCK = threading.Lock()
DOC_STATE = {
    "parsing": False, "generating": False,
    "startedAt": 0, "finishedAt": 0, "log": [], "error": None, "stats": None,
}


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return default


async def _parse_job(only: str | None) -> dict:
    import parse_docs

    loop = asyncio.get_running_loop()
    return await loop.run_in_executor(None, parse_docs.parse_all, only)


async def _generate_job(doc_ids: list[str] | None, per_chunk: int) -> dict:
    import gen_qa

    return await gen_qa.generate(doc_ids, per_chunk)


def parse_sync() -> None:
    with DOC_LOCK:
        DOC_STATE.update(parsing=True, startedAt=time.time(), finishedAt=0, error=None, log=[], stats=None)
        try:
            res = call(_parse_job(None), timeout=900)
            DOC_STATE["log"] = [f"解析成功：{n}" for n in res.get("ok", [])] \
                + [f"解析失败：{f.get('name')}（{f.get('error')}）" for f in res.get("failed", [])]
            if res.get("failed"):
                DOC_STATE["error"] = f"{len(res['failed'])} 个文档解析失败"
        except Exception as e:  # noqa: BLE001
            DOC_STATE["error"] = str(e)
        finally:
            DOC_STATE.update(parsing=False, finishedAt=time.time())


def generate_sync(doc_ids: list[str] | None, per_chunk: int) -> None:
    with DOC_LOCK:
        DOC_STATE.update(generating=True, startedAt=time.time(), finishedAt=0, error=None, log=[], stats=None)
        try:
            stats = call(_generate_job(doc_ids, per_chunk), timeout=3600)
            DOC_STATE["stats"] = stats
            DOC_STATE["log"] = [
                f"处理 {stats.get('docs')} 个文档 / {stats.get('chunks')} 个分块",
                f"新增 {stats.get('generated')} 条，丢弃 {stats.get('dropped')} 条，用时 {stats.get('seconds')}s",
            ]
        except Exception as e:  # noqa: BLE001
            DOC_STATE["error"] = str(e)
        finally:
            DOC_STATE.update(generating=False, finishedAt=time.time())


def list_docs() -> list[dict]:
    index = read_json(INDEX_FILE, {"docs": []})
    pairs = read_json(PAIRS_FILE, {"pairs": []}).get("pairs", [])
    by_doc: dict[str, int] = {}
    for p in pairs:
        by_doc[p.get("docId", "")] = by_doc.get(p.get("docId", ""), 0) + 1
    out = []
    for d in index.get("docs", []):
        out.append({
            "id": d["id"], "name": d["name"], "ext": d.get("ext", ""),
            "chars": d.get("chars", 0), "chunks": len(d.get("chunks", [])),
            "parsedAt": d.get("parsedAt", 0), "pairs": by_doc.get(d["id"], 0),
        })
    return out


def list_pairs(status: str | None) -> list[dict]:
    pairs = read_json(PAIRS_FILE, {"pairs": []}).get("pairs", [])
    if status and status != "all":
        pairs = [p for p in pairs if p.get("status") == status]
    # 源文只给前 400 字，列表展示够用，避免响应过大
    return [{**p, "source": (p.get("source") or "")[:400]} for p in pairs]


def review_pairs(ids: list[str], action: str) -> dict:
    store = read_json(PAIRS_FILE, {"pairs": []})
    pairs = store.get("pairs", [])
    idset = set(ids)
    if action == "delete":
        pairs = [p for p in pairs if p.get("id") not in idset]
        changed = len(store.get("pairs", [])) - len(pairs)
    else:
        target = "已通过" if action == "approve" else "已驳回"
        changed = 0
        for p in pairs:
            if p.get("id") in idset:
                p["status"] = target
                p["reviewedAt"] = int(time.time())
                changed += 1
    store["pairs"] = pairs
    store["updatedAt"] = int(time.time())
    PAIRS_FILE.write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"changed": changed, "total": len(pairs)}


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
        query = self.path.split("?")[1] if "?" in self.path else ""
        params = {k: unquote(v) for k, v in (kv.split("=", 1) for kv in query.split("&") if "=" in kv)}

        if path == "/docs":
            return self._send(200, {"ok": True, "docs": list_docs(),
                                    "docsDir": str(DOCS_DIR), "task": DOC_STATE})
        if path == "/qa/status":
            store = read_json(PAIRS_FILE, {"pairs": []})
            pairs = store.get("pairs", [])
            counts: dict[str, int] = {}
            for p in pairs:
                counts[p.get("status", "待审核")] = counts.get(p.get("status", "待审核"), 0) + 1
            return self._send(200, {"ok": True, "task": DOC_STATE, "total": len(pairs),
                                    "counts": counts, "stats": store.get("stats")})
        if path == "/qa/pairs":
            status = params.get("status")
            return self._send(200, {"ok": True, "pairs": list_pairs(status)})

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

        if path == "/docs/parse":
            if DOC_STATE["parsing"] or DOC_STATE["generating"]:
                return self._send(409, {"ok": False, "message": "解析或生成任务正在运行，请稍候"})
            threading.Thread(target=parse_sync, daemon=True).start()
            return self._send(202, {"ok": True, "message": "已开始解析文档"})

        if path == "/qa/generate":
            if DOC_STATE["parsing"] or DOC_STATE["generating"]:
                return self._send(409, {"ok": False, "message": "解析或生成任务正在运行，请稍候"})
            if not configured():
                return self._send(503, {"ok": False, "message": "未配置 YADEA_API_KEY，无法生成问答对"})
            doc_ids = [str(d) for d in (body.get("docIds") or []) if str(d).strip()]
            per_chunk = max(1, min(6, int(body.get("perChunk") or 3)))
            threading.Thread(target=generate_sync, args=(doc_ids or None, per_chunk), daemon=True).start()
            return self._send(202, {"ok": True, "message": "已开始生成问答对",
                                    "docIds": doc_ids, "perChunk": per_chunk})

        if path == "/qa/review":
            ids = [str(i) for i in (body.get("ids") or []) if str(i).strip()]
            action = str(body.get("action") or "")
            if not ids or action not in ("approve", "reject", "delete"):
                return self._send(400, {"ok": False, "message": "需要 ids 与 action(approve/reject/delete)"})
            return self._send(200, {"ok": True, **review_pairs(ids, action)})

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
