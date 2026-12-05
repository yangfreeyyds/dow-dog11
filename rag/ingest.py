"""
知识库入库：把 rag/knowledge.json（由 export_knowledge.mjs 导出）切成语义块，
经 RAG-Anything 的 insert_content_list 写入 LightRAG 向量库 + 知识图谱。

切块策略（针对结构化表格，不是长文档）：
  - 一行 = 一个语义块，块内用「字段名：值」列出全部非空字段，保留表名与主键便于引用
  - 占位值（待补充 / 待门店确认 / 【待填】）照常入库，让检索能明确回答「该数据尚未提供」
    而不是让模型自由发挥编造雅迪参数
  - 按表批量插入 + 一行一个独立文档：一张表一次调用，LightRAG 内部并发抽取实体关系
    （逐条插入会退化成串行，全量要几小时）。
    不用 RAG-Anything 的 insert_content_list，是因为它会把内容合并后按 token 二次切分，
    多行会挤进同一个块（实测「P03 小陈」被召回成「P01 王哥」）；
    也不用 ainsert_custom_chunks，它只抽取不合并图谱（实测实体/关系落盘为 0）。

用法：
  python rag/ingest.py                 # 全量入库
  python rag/ingest.py --only qa       # 只入库某张表
  python rag/ingest.py --reset         # 清空向量库后重入库
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import re
import shutil
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from engine import WORKING_DIR, engine  # noqa: E402

RAG_DIR = Path(__file__).resolve().parent
KNOWLEDGE_FILE = RAG_DIR / "knowledge.json"

PLACEHOLDER_RE = re.compile(r"^(待补充|待填|【待填.*】|—|-|空表|待门店确认|待官方或门店确认.*)$")


def is_placeholder(v: str) -> bool:
    return not v or bool(PLACEHOLDER_RE.match(v.strip()))


def label_of(col: dict) -> str:
    return col.get("label") or col.get("key") or ""


def row_to_text(table: dict, row: dict) -> str:
    """一行 → 一段可检索的中文文本。"""
    pk = table.get("pk")
    head = f"【{table['name']}】"
    pk_col = next((c for c in table["columns"] if c["key"] == pk), None) if pk else None
    if pk and row.get(pk):
        head += f"{label_of(pk_col or {'label': pk})}：{row[pk]}"

    parts: list[str] = []
    pending: list[str] = []
    for col in table["columns"]:
        key = col["key"]
        if key == pk:
            continue
        v = str(row.get(key, "") or "").strip()
        if not v:
            continue
        if is_placeholder(v):
            pending.append(label_of(col))
        else:
            parts.append(f"{label_of(col)}：{v}")

    body = "；".join(parts)
    if pending:
        body += f"\n（尚未提供、需门店或官方确认的字段：{'、'.join(pending)}）"
    if table.get("note"):
        body += f"\n（表说明：{table['note']}）"
    return f"{head}\n{body}".strip()


def build_batches(payload: dict, only: str | None) -> list[dict]:
    """按表分组，每组一个批次（一行一个独立文档）。"""
    batches: list[dict] = []
    for table in payload["tables"]:
        if only and table["id"] != only:
            continue
        chunks: list[str] = []
        ids: list[str] = []
        for idx, row in enumerate(table["rows"]):
            text = row_to_text(table, row)
            if len(text) < 12:
                continue
            chunks.append(text)
            seed = f"{table['id']}|{idx}|{text}"
            ids.append("kb-" + hashlib.sha1(seed.encode("utf-8")).hexdigest()[:24])
        if not chunks:
            continue
        batches.append({
            "table_id": table["id"],
            "table_name": table["name"],
            "file_path": f"knowledge/{table['id']}.md",
            "chunks": chunks,
            "ids": ids,
        })
    return batches


async def run(only: str | None = None, reset: bool = False, file: str | None = None) -> dict:
    """入库主流程。返回统计，便于服务端在进程内直接调用。"""
    payload = json.loads(Path(file or KNOWLEDGE_FILE).read_text(encoding="utf-8"))
    batches = build_batches(payload, only)
    total = sum(len(b["chunks"]) for b in batches)
    if not batches:
        print("[ingest] 没有可入库的内容", flush=True)
        return {"inserted": 0, "tables": [], "stats": {}}

    if reset and WORKING_DIR.exists():
        shutil.rmtree(WORKING_DIR, ignore_errors=True)
        print(f"[ingest] 已清空 {WORKING_DIR}", flush=True)

    print(f"[ingest] 待入库 {total} 条 / {len(batches)} 张表：{[b['table_id'] for b in batches]}", flush=True)
    t0 = time.time()
    await engine.start()

    done = 0
    for b in batches:
        t1 = time.time()
        await engine.insert_chunks(b["chunks"], file_path=b["file_path"], ids=b["ids"])
        done += len(b["chunks"])
        print(f"[ingest] {b['table_id']:<18} {len(b['chunks']):>3} 条  {time.time() - t1:>5.0f}s  "
              f"累计 {done}/{total}  总 {time.time() - t0:.0f}s", flush=True)

    stats = await engine.stats()
    print(f"[ingest] 完成：{done} 条，用时 {time.time() - t0:.0f}s", flush=True)
    print(f"[ingest] 索引状态：{json.dumps(stats, ensure_ascii=False)}", flush=True)
    return {"inserted": done, "tables": [b["table_id"] for b in batches], "stats": stats}


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="只入库指定表 id（如 qa / pressures）")
    ap.add_argument("--reset", action="store_true", help="清空向量库后重新入库")
    ap.add_argument("--file", default=str(KNOWLEDGE_FILE))
    args = ap.parse_args()
    await run(only=args.only, reset=args.reset, file=args.file)
    await engine.close()


if __name__ == "__main__":
    asyncio.run(main())
