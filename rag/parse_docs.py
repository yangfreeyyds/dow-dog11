"""
知识文档解析：把门店给的各种格式资料统一成「带小标题的文本分块」。

支持格式（刻意只用轻量解析库，不引入 MinerU/torch）：
  .pdf   pypdf 按页抽文本
  .docx  python-docx 段落 + 表格
  .xlsx  openpyxl 按工作表逐行转「列名：值」
  .csv   标准库，按行转「列名：值」
  .md/.txt  按标题 / 空行分段

输出：
  rag/parsed/index.json   所有文档的分块清单（问答对生成与检索共用）
  rag/parsed/<doc_id>.md  便于人工核对的可读版本

用法：
  python rag/parse_docs.py            # 解析 rag/docs 下所有文件
  python rag/parse_docs.py --file X   # 只解析一个
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import time
from pathlib import Path
from typing import Any

RAG_DIR = Path(__file__).resolve().parent
DOCS_DIR = RAG_DIR / "docs"
PARSED_DIR = RAG_DIR / "parsed"
INDEX_FILE = PARSED_DIR / "index.json"

SUPPORTED = {".pdf", ".docx", ".xlsx", ".xlsm", ".csv", ".md", ".txt"}

# 一个分块的目标字数。太大模型容易漏要点，太小上下文断裂、问答对重复。
CHUNK_CHARS = 900
CHUNK_MAX = 1300


# ------------------------------ 基础工具 ------------------------------
def clean(text: str) -> str:
    """统一空白、去掉控制字符与重复空行。"""
    t = str(text or "").replace("\u3000", " ").replace("\xa0", " ")
    t = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", t)
    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()


def doc_id_of(path: Path) -> str:
    """文件名 + 内容哈希：同名文件改了内容会得到新 id，避免读到旧解析结果。"""
    h = hashlib.sha1(path.read_bytes()).hexdigest()[:10]
    stem = re.sub(r"[^\w\u4e00-\u9fa5-]+", "_", path.stem)[:40]
    return f"{stem}-{h}"


# ------------------------------ 各格式解析 ------------------------------
def parse_txt(path: Path) -> list[dict]:
    raw = path.read_text(encoding="utf-8", errors="replace")
    return split_markdownish(raw)


def parse_md(path: Path) -> list[dict]:
    return split_markdownish(path.read_text(encoding="utf-8", errors="replace"))


def split_markdownish(raw: str) -> list[dict]:
    """按标题切段；没有标题就按空行分段。返回 [{heading, text}]。"""
    lines = clean(raw).split("\n")
    sections: list[dict] = []
    heading = ""
    buf: list[str] = []

    def flush() -> None:
        body = "\n".join(buf).strip()
        if body:
            sections.append({"heading": heading, "text": body})
        buf.clear()

    for line in lines:
        m = re.match(r"^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$", line)
        if m:
            flush()
            heading = m.group(2).strip()
            continue
        # 中文资料里常见的「一、xxx」「1. xxx」独立成行的小标题
        if re.match(r"^\s*[一二三四五六七八九十]+[、.．]\s*\S{2,40}$", line) and len(buf) > 0:
            flush()
            heading = line.strip()
            continue
        buf.append(line)
    flush()

    if not sections:
        # 完全没有结构：按空行分段
        for para in re.split(r"\n\s*\n", clean(raw)):
            if para.strip():
                sections.append({"heading": "", "text": para.strip()})
    return sections


def parse_pdf(path: Path) -> list[dict]:
    from pypdf import PdfReader

    reader = PdfReader(str(path))
    sections: list[dict] = []
    for i, page in enumerate(reader.pages):
        try:
            text = clean(page.extract_text() or "")
        except Exception as e:  # noqa: BLE001
            text = f"（第 {i + 1} 页解析失败：{e}）"
        if text:
            sections.append({"heading": f"第 {i + 1} 页", "text": text})
    return sections


def parse_docx(path: Path) -> list[dict]:
    from docx import Document

    doc = Document(str(path))
    sections: list[dict] = []
    heading = ""
    buf: list[str] = []

    def flush() -> None:
        body = "\n".join(buf).strip()
        if body:
            sections.append({"heading": heading, "text": body})
        buf.clear()

    for p in doc.paragraphs:
        text = clean(p.text)
        if not text:
            continue
        style = (p.style.name or "").lower() if p.style is not None else ""
        if style.startswith("heading") or style.startswith("title"):
            flush()
            heading = text
            continue
        buf.append(text)
    flush()

    # 表格：按行转「列名：值」，一行一段，避免参数被拆散
    for ti, table in enumerate(doc.tables):
        rows = [[clean(c.text) for c in r.cells] for r in table.rows]
        if not rows:
            continue
        header = rows[0]
        for ri, row in enumerate(rows[1:], start=1):
            pairs = [f"{header[i] if i < len(header) and header[i] else f'列{i + 1}'}：{v}"
                     for i, v in enumerate(row) if v]
            if pairs:
                sections.append({"heading": f"表格{ti + 1} 第{ri}行", "text": "；".join(pairs)})
    return sections


def sheet_rows_to_sections(rows: list[list[Any]], sheet_name: str) -> list[dict]:
    if not rows:
        return []
    header = [clean(h) or f"列{i + 1}" for i, h in enumerate(rows[0])]
    out: list[dict] = []
    for ri, row in enumerate(rows[1:], start=1):
        pairs = []
        for i, v in enumerate(row):
            val = clean(v if not isinstance(v, float) else (int(v) if v.is_integer() else v))
            if not val:
                continue
            pairs.append(f"{header[i] if i < len(header) else f'列{i + 1}'}：{val}")
        if pairs:
            out.append({"heading": f"{sheet_name} 第{ri}行", "text": "；".join(pairs)})
    return out


def parse_xlsx(path: Path) -> list[dict]:
    from openpyxl import load_workbook

    wb = load_workbook(str(path), data_only=True, read_only=True)
    sections: list[dict] = []
    for ws in wb.worksheets:
        rows = [[c for c in r] for r in ws.iter_rows(values_only=True)]
        sections += sheet_rows_to_sections(rows, ws.title)
    wb.close()
    return sections


def parse_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", errors="replace", newline="") as f:
        rows = list(csv.reader(f))
    return sheet_rows_to_sections(rows, path.stem)


PARSERS = {
    ".pdf": parse_pdf, ".docx": parse_docx, ".xlsx": parse_xlsx, ".xlsm": parse_xlsx,
    ".csv": parse_csv, ".md": parse_md, ".txt": parse_txt,
}


# ------------------------------ 分块 ------------------------------
def chunk_sections(sections: list[dict]) -> list[dict]:
    """把段落合并成不超过 CHUNK_MAX 的块；过短的相邻段落会合并，避免碎片化。"""
    chunks: list[dict] = []
    cur_head = ""
    cur: list[str] = []
    cur_len = 0

    def push() -> None:
        nonlocal cur, cur_len, cur_head
        body = "\n".join(cur).strip()
        if body:
            chunks.append({"idx": len(chunks), "heading": cur_head, "text": body, "chars": len(body)})
        cur, cur_len = [], 0

    for sec in sections:
        text = (sec.get("text") or "").strip()
        if not text:
            continue
        head = (sec.get("heading") or "").strip()
        # 单段超长（PDF 整页无结构）：按句号硬切
        if len(text) > CHUNK_MAX:
            if cur:
                push()
            for piece in hard_split(text):
                chunks.append({"idx": len(chunks), "heading": head, "text": piece, "chars": len(piece)})
            continue
        if cur_len + len(text) > CHUNK_CHARS and cur:
            push()
            cur_head = head
        elif not cur:
            cur_head = head
        cur.append(f"【{head}】\n{text}" if head else text)
        cur_len += len(text)
    if cur:
        push()
    return chunks


def hard_split(text: str) -> list[str]:
    parts = re.split(r"(?<=[。！？；\n])", text)
    out, buf, n = [], [], 0
    for p in parts:
        if n + len(p) > CHUNK_CHARS and buf:
            out.append("".join(buf).strip())
            buf, n = [], 0
        buf.append(p)
        n += len(p)
    if buf:
        out.append("".join(buf).strip())
    return [x for x in out if x]


# ------------------------------ 主流程 ------------------------------
def parse_one(path: Path) -> dict:
    ext = path.suffix.lower()
    parser = PARSERS.get(ext)
    if not parser:
        raise ValueError(f"不支持的格式：{ext}（支持 {'/'.join(sorted(SUPPORTED))}）")
    sections = parser(path)
    chunks = chunk_sections(sections)
    doc_id = doc_id_of(path)
    def block(c: dict) -> str:
        head = c.get("heading") or f"分块 {c['idx'] + 1}"
        return f"## {head}\n\n{c['text']}"

    md = "\n\n".join(block(c) for c in chunks)
    return {
        "id": doc_id,
        "name": path.name,
        "ext": ext,
        "path": str(path),
        "size": path.stat().st_size,
        "chars": sum(c["chars"] for c in chunks),
        "sections": len(sections),
        "chunks": chunks,
        "parsedAt": int(time.time()),
        "markdown": md,
    }


def load_index() -> dict:
    if INDEX_FILE.exists():
        try:
            return json.loads(INDEX_FILE.read_text(encoding="utf-8"))
        except Exception:  # noqa: BLE001
            pass
    return {"docs": []}


def save_index(index: dict) -> None:
    PARSED_DIR.mkdir(parents=True, exist_ok=True)
    INDEX_FILE.write_text(json.dumps(index, ensure_ascii=False, indent=2), encoding="utf-8")


def parse_all(only: str | None = None) -> dict:
    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    PARSED_DIR.mkdir(parents=True, exist_ok=True)
    index = load_index()
    keep: dict[str, dict] = {d["id"]: d for d in index.get("docs", [])}

    files = [p for p in sorted(DOCS_DIR.rglob("*")) if p.is_file() and p.suffix.lower() in SUPPORTED]
    if only:
        files = [p for p in files if p.name == only or p.stem == only or str(p) == only]

    ok, failed = [], []
    for p in files:
        try:
            doc = parse_one(p)
            (PARSED_DIR / f"{doc['id']}.md").write_text(doc.pop("markdown"), encoding="utf-8")
            keep[doc["id"]] = doc
            ok.append(doc)
            print(f"[parse] {doc['name']:<32} {doc['chars']:>6} 字  {len(doc['chunks']):>3} 块", flush=True)
        except Exception as e:  # noqa: BLE001
            failed.append({"name": p.name, "error": str(e)})
            print(f"[parse] {p.name} 失败：{e}", flush=True)

    # 清掉源文件已删除的文档
    alive = {doc_id_of(p) for p in files} if not only else set(keep)
    docs = [d for d in keep.values() if d["id"] in alive] if not only else list(keep.values())
    index = {"docs": docs, "updatedAt": int(time.time())}
    save_index(index)
    return {"ok": [d["name"] for d in ok], "failed": failed, "total": len(docs)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--file", help="只解析指定文件名")
    args = ap.parse_args()
    res = parse_all(args.file)
    print(f"[parse] 完成：本次解析 {len(res['ok'])} 个，失败 {len(res['failed'])} 个，库内共 {res['total']} 个文档")
    if res["failed"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
