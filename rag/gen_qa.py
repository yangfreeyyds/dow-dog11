"""
从解析后的知识文档生成「导购问答对」，字段直接对齐后台「导购QA」表。

流程：parsed/index.json 的每个分块 → deepseek-v4-flash 抽取问答对 → 去重 → qa_pairs.json（待审核）
审核通过后由后台写入导购QA 表，陪练引擎即可用它出题和判分。

硬约束（写进提示词并在后处理里再校验一次）：
  1. 只能使用分块原文里出现的信息，禁止补充任何原文没有的数字、参数、价格、质保期限。
  2. 原文没写清楚的地方，答案必须写「以官方参数为准 / 以门店当日政策为准 / 以保修卡条款为准」，
     并在 redline 里标注，不允许模型替门店编一个答案。
  3. 顾客问题要像真实顾客在门店说的话，不要写成文档目录标题。

用法：
  python rag/gen_qa.py                     # 全部文档
  python rag/gen_qa.py --doc <doc_id>      # 指定文档
  python rag/gen_qa.py --per-chunk 4       # 每块最多几条
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import os
import re
import time
from pathlib import Path
from typing import Any

from openai import AsyncOpenAI

RAG_DIR = Path(__file__).resolve().parent
PARSED_DIR = RAG_DIR / "parsed"
INDEX_FILE = PARSED_DIR / "index.json"
PAIRS_FILE = RAG_DIR / "qa_pairs.json"

BASE_URL = (os.environ.get("YADEA_API_BASE") or "https://token.yadea.com.cn/v1").rstrip("/")
API_KEY = os.environ.get("YADEA_API_KEY") or ""
CHAT_MODEL = os.environ.get("YADEA_CHAT_MODEL") or "deepseek-v4-flash"

MAX_ASYNC = int(os.environ.get("QA_MAX_ASYNC") or 6)

# 导购QA 表的列顺序（后台导入用）
QA_COLUMNS = ["id", "category", "question", "similar", "keywords", "answer",
              "action", "redline", "handoff", "ref", "updated", "status"]
CSV_HEADER = ["问题ID★", "分类", "客户问题", "相似问法", "匹配关键词", "标准答案",
              "建议引导动作", "备注/红线", "转人工标记", "关联资料", "更新日期", "数据状态"]

CATEGORIES = ["产品参数", "续航电池", "价格活动", "质保售后", "上牌驾照", "充电安全", "竞品对比", "政策合规"]

SYSTEM = """你是电动车门店的导购培训专家。你的任务是把一段「门店知识资料」拆成顾客会问、导购要答的问答对。

必须遵守：
1. 只使用【资料原文】里明确出现的信息。禁止补充原文没有的数字、参数、价格、续航、质保期限、政策。
2. 原文没写清楚或没写的，答案必须写「以官方参数为准」「以门店当日政策为准」「以保修卡条款为准」
   「以当地交管规定为准」这类口径，并在 redline 写明「原文未提供，禁止编造」。
3. 顾客问题要像真实顾客在门店说的话（口语、一句话），不要照抄资料标题。
4. 答案写成导购能直接照说的话，60-160 字，先给结论再给依据，不要出现「根据资料」「原文」这类词。
5. 涉及绝对化承诺（保证续航、终身质保、最低价、无需驾照、私下返现）的问题，redline 必须写
   「禁止承诺绝对化/越权，按官方口径回答」，handoff 视情况填「是」。
6. 不要生成与资料无关的通用销售话术。

只输出 JSON，格式：
{"pairs":[{"category":"分类","question":"顾客问题","similar":"相似问法1；相似问法2",
"keywords":"关键词1；关键词2；关键词3","answer":"标准答案","action":"建议引导动作",
"redline":"红线提醒","handoff":"是/否"}]}

category 只能取：产品参数、续航电池、价格活动、质保售后、上牌驾照、充电安全、竞品对比、政策合规。
没有可生成的问答对时输出 {"pairs":[]}。"""


def today() -> str:
    return time.strftime("%Y-%m-%d")


def load_pairs() -> dict:
    if PAIRS_FILE.exists():
        try:
            return json.loads(PAIRS_FILE.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            pass
    return {"pairs": [], "updatedAt": 0}


def save_pairs(data: dict) -> None:
    PAIRS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def extract_json(text: str) -> dict:
    """模型偶尔会包 ```json 或前后带话，容错取出第一个 JSON 对象。"""
    t = (text or "").strip()
    t = re.sub(r"^```(?:json)?", "", t).strip()
    t = re.sub(r"```$", "", t).strip()
    try:
        return json.loads(t)
    except Exception:  # noqa: BLE001
        i, j = t.find("{"), t.rfind("}")
        if i >= 0 and j > i:
            try:
                return json.loads(t[i:j + 1])
            except Exception:  # noqa: BLE001
                pass
    return {"pairs": []}


# 答案里出现具体数字但分块原文没有 → 视为编造风险，直接丢弃这一条
NUM_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:公里|km|KM|元|块|年|个月|天|小时|次|%)")
SAFE_NUM_CONTEXT = ("官方", "为准", "以门店", "保修卡", "交管", "待确认", "未提供")


def looks_fabricated(answer: str, source: str) -> bool:
    for m in NUM_RE.finditer(answer or ""):
        num = re.match(r"\d+(?:\.\d+)?", m.group(0))
        if not num:
            continue
        token = num.group(0)
        if token in source:
            continue
        # 允许「以官方参数为准」这类口径句里带数字（极少见），其余一律判风险
        around = (answer or "")[max(0, m.start() - 12):m.end() + 12]
        if any(k in around for k in SAFE_NUM_CONTEXT):
            continue
        return True
    return False


def normalize(item: dict, doc: dict, chunk: dict, seq: int) -> dict | None:
    q = str(item.get("question") or "").strip()
    a = str(item.get("answer") or "").strip()
    if len(q) < 4 or len(a) < 12:
        return None
    if looks_fabricated(a, chunk.get("text", "")):
        return None
    cat = str(item.get("category") or "").strip()
    if cat not in CATEGORIES:
        cat = "产品参数"
    return {
        "id": f"DQ{seq:04d}",
        "category": cat,
        "question": q[:120],
        "similar": str(item.get("similar") or "").strip()[:200],
        "keywords": str(item.get("keywords") or "").strip()[:140],
        "answer": a[:600],
        "action": str(item.get("action") or "").strip()[:140],
        "redline": str(item.get("redline") or "").strip()[:180],
        "handoff": "是" if str(item.get("handoff") or "").strip() in ("是", "true", "True", "1") else "否",
        "ref": f"{doc['name']} · {chunk.get('heading') or '分块 ' + str(chunk['idx'] + 1)}"[:130],
        "docId": doc["id"],
        "docName": doc["name"],
        "chunkIdx": chunk["idx"],
        "source": chunk.get("text", "")[:1500],
        "updated": today(),
        "status": "待审核",
    }


async def gen_for_chunk(client: AsyncOpenAI, sem: asyncio.Semaphore,
                        doc: dict, chunk: dict, per_chunk: int) -> list[dict]:
    user = (
        f"【资料来源】{doc['name']}｜{chunk.get('heading') or '分块 ' + str(chunk['idx'] + 1)}\n"
        f"【资料原文】\n{chunk['text']}\n\n"
        f"请生成最多 {per_chunk} 条问答对。只输出 JSON。"
    )
    async with sem:
        for attempt in range(3):
            try:
                resp = await client.chat.completions.create(
                    model=CHAT_MODEL,
                    messages=[{"role": "system", "content": SYSTEM},
                              {"role": "user", "content": user}],
                    temperature=0.3,
                    max_tokens=1600,
                    timeout=90,
                )
                data = extract_json(resp.choices[0].message.content or "")
                pairs = data.get("pairs")
                return [p for p in (pairs or []) if isinstance(p, dict)][:per_chunk]
            except Exception as e:  # noqa: BLE001
                if attempt == 2:
                    print(f"[qa] 分块失败 {doc['name']}#{chunk['idx']}：{e}", flush=True)
                    return []
                await asyncio.sleep(2 * (attempt + 1))
    return []


async def generate(doc_ids: list[str] | None, per_chunk: int) -> dict:
    if not API_KEY:
        raise RuntimeError("未配置 YADEA_API_KEY，无法生成问答对")
    index = json.loads(INDEX_FILE.read_text(encoding="utf-8"))
    docs = index.get("docs", [])
    if doc_ids:
        docs = [d for d in docs if d["id"] in doc_ids or d["name"] in doc_ids]

    store = load_pairs()
    existing = store.get("pairs", [])
    # 重新生成时按文档覆盖，避免同一文档堆积重复条目
    if doc_ids:
        keep = [p for p in existing if p.get("docId") not in {d["id"] for d in docs}]
    else:
        keep = []
    seen_q = {re.sub(r"\W+", "", p.get("question", "")).lower() for p in keep}

    client = AsyncOpenAI(api_key=API_KEY, base_url=BASE_URL)
    sem = asyncio.Semaphore(MAX_ASYNC)
    jobs = [(d, c) for d in docs for c in d.get("chunks", [])]
    print(f"[qa] 待处理 {len(docs)} 个文档 / {len(jobs)} 个分块，每块最多 {per_chunk} 条", flush=True)

    t0 = time.time()
    results = await asyncio.gather(*(gen_for_chunk(client, sem, d, c, per_chunk) for d, c in jobs))
    await client.close()

    new_pairs: list[dict] = []
    dropped = 0
    seq = len(keep) + 1
    for (doc, chunk), items in zip(jobs, results):
        for it in items:
            p = normalize(it, doc, chunk, seq)
            if not p:
                dropped += 1
                continue
            key = re.sub(r"\W+", "", p["question"]).lower()
            if key in seen_q:
                dropped += 1
                continue
            seen_q.add(key)
            new_pairs.append(p)
            seq += 1

    all_pairs = keep + new_pairs
    store = {"pairs": all_pairs, "updatedAt": int(time.time()),
             "stats": {"docs": len(docs), "chunks": len(jobs), "generated": len(new_pairs),
                       "dropped": dropped, "seconds": int(time.time() - t0)}}
    save_pairs(store)
    print(f"[qa] 完成：新增 {len(new_pairs)} 条，丢弃 {dropped} 条（重复或疑似编造），"
          f"待审核共 {len(all_pairs)} 条，用时 {int(time.time() - t0)}s", flush=True)
    return store["stats"]


def export_csv(out: Path, only_ids: list[str] | None = None) -> int:
    pairs = load_pairs().get("pairs", [])
    if only_ids:
        pairs = [p for p in pairs if p["id"] in only_ids]
    with out.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(CSV_HEADER)
        for p in pairs:
            w.writerow([p.get(k, "") for k in QA_COLUMNS])
    return len(pairs)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--doc", action="append", help="只处理指定文档 id 或文件名，可重复")
    ap.add_argument("--per-chunk", type=int, default=3)
    ap.add_argument("--csv", help="把结果导出成 CSV")
    args = ap.parse_args()

    if args.csv:
        n = export_csv(Path(args.csv))
        print(f"[qa] 已导出 {n} 条到 {args.csv}")
        return
    asyncio.run(generate(args.doc, max(1, min(6, args.per_chunk))))


if __name__ == "__main__":
    main()
