"""
RAG-Anything 引擎封装（雅迪网关版）

底层：LightRAG（向量 + 知识图谱） + RAGAnything（多模态/内容列表插入层）
模型：全部走雅迪自建 OpenAI 兼容网关
  - embedding: text-embedding-v4（1024 维）
  - chat:      deepseek-v4-flash（可用 YADEA_CHAT_MODEL 覆盖）

刻意不装 MinerU / Docling：本项目知识库是结构化表格与文本，
走 insert_content_list（预解析内容直插）即可，省掉数 GB 的 torch 依赖。
"""

from __future__ import annotations

import asyncio
import logging
import os
from functools import partial
from pathlib import Path
from typing import Any

from lightrag import LightRAG, QueryParam
from lightrag.kg.shared_storage import initialize_pipeline_status
from lightrag.llm.openai import openai_complete_if_cache, openai_embed
from lightrag.utils import EmbeddingFunc

RAG_DIR = Path(__file__).resolve().parent
ROOT = RAG_DIR.parent

BASE_URL = (os.environ.get("YADEA_API_BASE") or "https://token.yadea.com.cn/v1").rstrip("/")
API_KEY = os.environ.get("YADEA_API_KEY") or ""
EMBED_MODEL = os.environ.get("YADEA_EMBED_MODEL") or "text-embedding-v4"
EMBED_DIM = int(os.environ.get("YADEA_EMBED_DIM") or 1024)
CHAT_MODEL = os.environ.get("YADEA_CHAT_MODEL") or "deepseek-v4-flash"
WORKING_DIR = Path(os.environ.get("RAG_WORKING_DIR") or (RAG_DIR / "storage"))

# 并发度：入库时每块都要调一次实体抽取 LLM + 一次 embedding，
# 默认 4/8 偏保守，全量入库会拖到小时级。
LLM_MAX_ASYNC = int(os.environ.get("RAG_LLM_MAX_ASYNC") or 12)
EMBED_MAX_ASYNC = int(os.environ.get("RAG_EMBED_MAX_ASYNC") or 16)

logger = logging.getLogger("rag.engine")


def configured() -> bool:
    return bool(API_KEY)


async def llm_model_func(prompt: str, system_prompt: str | None = None,
                         history_messages: list | None = None, **kwargs: Any) -> str:
    """LightRAG 文本模型回调：走雅迪网关，带缓存。"""
    return await openai_complete_if_cache(
        CHAT_MODEL,
        prompt,
        system_prompt=system_prompt,
        history_messages=history_messages or [],
        api_key=API_KEY,
        base_url=BASE_URL,
        **kwargs,
    )


def build_embedding_func() -> EmbeddingFunc:
    return EmbeddingFunc(
        embedding_dim=EMBED_DIM,
        max_token_size=8192,
        func=partial(
            openai_embed.func,
            model=EMBED_MODEL,
            api_key=API_KEY,
            base_url=BASE_URL,
        ),
    )


class RagEngine:
    """单例式引擎：进程内只初始化一次，供入库与查询共用。"""

    def __init__(self) -> None:
        self._lock = asyncio.Lock()
        self.rag: LightRAG | None = None
        self.anything: Any = None
        self.ready = False

    async def start(self) -> None:
        if self.ready:
            return
        async with self._lock:
            if self.ready:
                return
            if not API_KEY:
                raise RuntimeError("未配置 YADEA_API_KEY，无法初始化向量引擎")
            WORKING_DIR.mkdir(parents=True, exist_ok=True)
            self.rag = LightRAG(
                working_dir=str(WORKING_DIR),
                llm_model_func=llm_model_func,
                embedding_func=build_embedding_func(),
                llm_model_max_async=LLM_MAX_ASYNC,
                embedding_func_max_async=EMBED_MAX_ASYNC,
            )
            await self.rag.initialize_storages()
            await initialize_pipeline_status()

            from raganything import RAGAnything, RAGAnythingConfig

            config = RAGAnythingConfig(
                working_dir=str(WORKING_DIR),
                parser="mineru",  # 仅为满足配置字段；本项目不走原始文档解析
                enable_image_processing=False,
                enable_table_processing=False,
                enable_equation_processing=False,
                display_content_stats=False,
            )
            self.anything = RAGAnything(lightrag=self.rag, config=config)
            # 只用 insert_content_list（预解析内容直插），不解析原始文档，因此无需 MinerU；
            # 跳过解析器安装校验，避免为文本知识库引入数 GB 的 torch 依赖。
            self.anything._parser_installation_checked = True
            self.ready = True
            logger.info("RAG 引擎就绪：%s（embedding=%s/%d，chat=%s）",
                        WORKING_DIR, EMBED_MODEL, EMBED_DIM, CHAT_MODEL)

    async def insert(self, content_list: list[dict], file_path: str, doc_id: str | None = None) -> None:
        """走 RAG-Anything 的内容列表插入（保留多模态扩展位）。"""
        await self.start()
        await self.anything.insert_content_list(
            content_list=content_list,
            file_path=file_path,
            doc_id=doc_id,
            display_stats=False,
        )

    async def insert_chunks(self, chunks: list[str], file_path: str, ids: list[str]) -> None:
        """每行一个独立文档批量入库，走 LightRAG 完整管线（实体抽取 + 图谱合并）。

        为什么不用 RAG-Anything 的 insert_content_list：它会把内容合并后按 chunk_token_size
        二次切分，结构化表格的多行会挤进同一个块（实测「P03 小陈」被召回成「P01 王哥」）。
        为什么不用 ainsert_custom_chunks：它只做抽取、跳过图谱合并，
        实测 entities/relations 落盘为 0，知识图谱检索能力会失效。
        因此这里把每一行作为一个独立文档交给 ainsert，既保证一行一块，又保留完整图谱。
        """
        await self.start()
        await self.rag.ainsert(
            input=chunks,
            ids=ids,
            file_paths=[file_path] * len(chunks),
        )

    async def search(self, query: str, mode: str = "hybrid", top_k: int = 8) -> dict:
        """纯检索：不调用生成模型，返回实体/关系/原文片段。"""
        await self.start()
        param = QueryParam(mode=mode, top_k=top_k, chunk_top_k=top_k, enable_rerank=False)
        return await self.rag.aquery_data(query, param)

    async def ask(self, query: str, mode: str = "hybrid", top_k: int = 8) -> str:
        """检索 + 生成：走 RAGAnything 的文本查询（复用其多模态排序与引用）。"""
        await self.start()
        param = QueryParam(mode=mode, top_k=top_k, chunk_top_k=top_k, enable_rerank=False)
        return await self.rag.aquery(query, param)

    async def stats(self) -> dict:
        await self.start()
        out: dict[str, Any] = {"workingDir": str(WORKING_DIR)}
        try:
            graph = self.rag.chunk_entity_relation_graph
            out["entities"] = len(await graph.get_all_nodes())
            out["relations"] = len(await graph.get_all_edges())
        except Exception as e:  # 图存储后端差异不应影响健康检查
            out["graphError"] = str(e)
        # 知识库走 ainsert（每行一个文档），doc_status 有完整计数，可直接用。
        try:
            counts = await self.rag.doc_status.get_all_status_counts()
            out["documents"] = counts.get("all", 0)
            out["processed"] = counts.get("processed", 0)
            out["docStatus"] = counts
        except Exception as e:
            out["docError"] = str(e)
        return out

    async def close(self) -> None:
        if self.rag is not None:
            try:
                await self.rag.finalize_storages()
            except Exception as e:
                logger.warning("关闭存储失败：%s", e)
        self.ready = False


engine = RagEngine()
