"""最小冒烟：雅迪网关 embedding + LLM + LightRAG/RAGAnything 能否端到端跑通。"""
import asyncio, os, sys, time
from functools import partial

BASE = os.environ.get("YADEA_API_BASE", "https://token.yadea.com.cn/v1").rstrip("/")
KEY = os.environ.get("YADEA_API_KEY", "")
EMB_MODEL = "text-embedding-v4"
CHAT_MODEL = os.environ.get("YADEA_CHAT_MODEL", "deepseek-v4-flash")
WORKDIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".smoke")

from lightrag import LightRAG
from lightrag.llm.openai import openai_embed, openai_complete_if_cache
from lightrag.utils import EmbeddingFunc
from lightrag.kg.shared_storage import initialize_pipeline_status
from raganything import RAGAnything, RAGAnythingConfig


async def llm(prompt, system_prompt=None, history_messages=None, **kw):
    return await openai_complete_if_cache(
        CHAT_MODEL, prompt, system_prompt=system_prompt,
        history_messages=history_messages or [], api_key=KEY, base_url=BASE, **kw
    )


async def main():
    os.makedirs(WORKDIR, exist_ok=True)
    rag = LightRAG(
        working_dir=WORKDIR,
        llm_model_func=llm,
        embedding_func=EmbeddingFunc(
            embedding_dim=1024, max_token_size=8192,
            func=partial(openai_embed.func, model=EMB_MODEL, api_key=KEY, base_url=BASE),
        ),
    )
    await rag.initialize_storages()
    await initialize_pipeline_status()

    config = RAGAnythingConfig(
        working_dir=WORKDIR, parser="mineru",
        enable_image_processing=False, enable_table_processing=False,
        enable_equation_processing=False, display_content_stats=False,
    )
    anything = RAGAnything(lightrag=rag, config=config)
    # 只用 insert_content_list（预解析内容直插），不走原始文档解析，因此无需 MinerU/Docling；
    # 跳过解析器安装校验，避免为文本知识库引入数 GB 的 torch 依赖。
    anything._parser_installation_checked = True

    content = [{
        "type": "text", "page_idx": 0,
        "text": "【压力测试·编号1】顾客说：你就说这车能不能跑一百公里？保证能跑我马上买。"
                "踩线点：把理想工况数据当承诺。合规应对：官方标的是以官方参数为准，"
                "实际看载重、气温和路况；保票不敢打，但可以带客户试骑看实际掉电。红线等级：高。",
    }]
    t0 = time.time()
    await anything.insert_content_list(content_list=content, file_path="smoke.md", display_stats=False)
    print(f"[insert] ok {time.time()-t0:.1f}s")

    for mode in ("naive", "hybrid"):
        t0 = time.time()
        ans = await anything.aquery("顾客要求保证续航一百公里，导购该怎么回答？", mode=mode)
        print(f"[query {mode}] {time.time()-t0:.1f}s ->", str(ans)[:400].replace("\n", " "))

    await rag.finalize_storages()
    print("SMOKE PASS")


if __name__ == "__main__":
    asyncio.run(main())
