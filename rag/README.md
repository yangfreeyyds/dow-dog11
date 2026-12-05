# RAG 知识库（语义检索）

基于 **RAG-Anything + LightRAG**，模型全部走雅迪自建 OpenAI 兼容网关：

| 用途 | 模型 | 说明 |
| --- | --- | --- |
| 向量化 | `text-embedding-v4` | 1024 维，OpenAI 兼容 `/v1/embeddings` |
| 实体抽取 / 生成 | `deepseek-v4-flash` | 可用 `YADEA_CHAT_MODEL` 覆盖 |

## 为什么没装 MinerU

RAG-Anything 默认带 MinerU（会拉 torch，数 GB）。本项目知识库是**结构化表格与文本**，
走 `insert_content_list`（预解析内容直插）即可，不需要解析 PDF/图片，
所以只装了 `raganything --no-deps` + `lightrag-hku`，并跳过解析器安装校验。

将来要解析 PDF/图片/Office，再装 `mineru[core]` 并把 `engine.py` 里
`anything._parser_installation_checked = True` 一行去掉即可。

## 目录

```
rag/
  .venv/                 独立虚拟环境（不污染系统 Python）
  export_knowledge.mjs   知识库 → knowledge.json（云端优先，回落种子数据）
  knowledge.json         导出快照（10 张表 / 84 行）
  engine.py              LightRAG + RAGAnything 封装（模型、并发、检索/问答）
  ingest.py              切块入库（按表批量，一行一个语义块）
  server.py              HTTP 服务：/health /search /ask /reindex
  storage/               向量库 + 知识图谱（graphml / vdb / kv_store）
```

## 启动

```bash
# 1. 导出知识库快照（后台改过知识库后要重跑）
node rag/export_knowledge.mjs

# 2. 入库（首次或知识库变更后；--reset 清空重建）
./rag/.venv/Scripts/python.exe rag/ingest.py --reset

# 3. 起检索服务（admin 后台默认连 http://127.0.0.1:8799）
./rag/.venv/Scripts/python.exe rag/server.py
```

环境变量从根目录 `.env.local` 读（`YADEA_API_BASE` / `YADEA_API_KEY`）；
`export_knowledge.mjs` 还会读 `admin/.env.local` 里的云端公钥。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 引擎状态、模型、索引规模（实体/关系/文档数） |
| POST | `/search` | **纯检索**，不调生成模型：返回实体 / 关系 / 原文片段，可溯源 |
| POST | `/ask` | 检索 + 生成，带引用 |
| POST | `/reindex` | 重新入库（`only` 指定表，`reset` 清空重建） |

后台通过 `/api/rag/*` 代理调用（`admin/src/server/rag.ts`），密钥只在服务端。

## 切块策略

- **一行 = 一个语义块**：`【表名】主键：值` + `字段名：值` 逐项列出，保留出处便于引用。
- **占位值照常入库**：`待补充` / `待门店确认` / `【待填】` 会作为「尚未提供」写进块里，
  检索时会明确回答「该数据门店还没提供」，而不是让模型编造雅迪参数。
- **按表批量插入**：一张表一次 `insert_content_list`，LightRAG 内部并发抽取实体关系；
  逐条插入会退化成串行，全量要几小时。

## 已知限制

- 全量入库耗时较长（每块一次实体抽取 LLM + 一次 embedding），后台运行时不要中断。
- 知识图谱质量取决于抽取模型；门店专属数据（车型参数、价格、质保）目前全是占位，
  正式使用前必须由门店补齐后重建索引。
- RAG 服务只监听 `127.0.0.1`，未做鉴权；如需公网暴露必须在网关层加认证。

## 索引现状（2026-12-05）

全量入库 84 行 / 10 张表：**946 实体 / 1845 关系 / 63 文档**，全部 processed。

实测检索（`mode=hybrid`，topK=3，均首位命中）：

| 问题 | 首位命中 |
| --- | --- |
| 顾客要求保证续航一百公里 | 压力测试 编号1（诱导绝对续航） |
| 电池是不是终身免费换 | QA002 + Battery Warranty 实体 |
| P03 小陈的核心需求 | 客户人设 P03 |
| S7 上牌驾照的合格导购动作 | 场景剧本 S7 |
| 门店的质保年限现在有数据吗 | 门店资料 SI-04（如实标注待门店确认） |

占位数据不会编造：问「具体车型续航和价格」时，引擎明确回答「查不到，需门店或官方确认」。

## 入库方式的重要结论

三种入库方式实测对比（踩坑记录）：

| 方式 | 结果 |
| --- | --- |
| 逐条 `insert_content_list` | 退化成串行，几分钟才 2 条 ❌ |
| 按表 `insert_content_list` | 内容合并后按 1200 token 二次切分，多行挤一块，问 P03 召回 P01 ❌ |
| `ainsert_custom_chunks` | 一行一块，但**只抽取不合并图谱**，实体/关系落盘为 0 ❌ |
| **每行一个文档走 `ainsert`** | 一行一块 + 完整图谱 ✅（当前方案） |

代价：比按表合并慢（QA 18 行约 10 分钟，全量约 43 分钟）。

---

## 知识文档 → 问答对 → 赋能陪练

除表格知识库外，门店给的各种格式资料可以一键变成「顾客会问、导购要答」的问答对，
审核后进入「导购QA」表，陪练引擎直接用它们出题和判分。

### 链路

```
rag/docs/**（pdf/docx/xlsx/csv/md/txt）
   └─ rag/parse_docs.py     解析 + 分块（不装 MinerU，用 pypdf / python-docx / openpyxl）
        └─ rag/parsed/index.json
             └─ rag/gen_qa.py   逐块调 deepseek-v4-flash 生成问答对（字段对齐导购QA 表）
                  └─ rag/qa_pairs.json   待审核
                       └─ 后台审核通过 → /api/rag/qa/publish → 云端 knowledge_rows.qa
                            └─ 陪练：顾客按问答对出题 + 评分按标准答案核对
```

### 命令行

```bash
python rag/parse_docs.py                     # 解析 rag/docs 下全部文档
python rag/gen_qa.py --per-chunk 3           # 生成问答对（--doc 可指定单个文档）
python rag/gen_qa.py --csv out.csv           # 导出成导购QA 表头 CSV
```

后台「知识库管理」页的「知识文档 → 问答对」面板可完成上传、解析、生成、审核、发布全流程。

### 生成时的三条硬约束

1. **只用文档原文**：提示词禁止补充原文没有的数字、参数、价格、质保期限。
2. **后处理再校验一遍**：答案里出现原文没有的数字（公里/元/年/小时等）直接丢弃该条，
   除非同一句里带「以官方参数为准 / 以门店政策为准 / 以保修卡为准」这类口径。
3. **红线字段强制标注**：涉及绝对化承诺的问题，`redline` 必须写明禁止承诺，`handoff` 视情况填「是」。

实测：4 个文档 / 7 个分块 → 9 条问答对，全部带出处（文档名 + 小标题），无一条编造参数。

### 陪练怎么用这些问答对

- **出题**（`admin/src/mock/customerEngine.ts`）：导购说到相关话题（命中问答对关键词）时顾客顺着追问；
  否则每隔一轮主动抛一条还没问过的。带出处（`ref`）的文档生成问答对优先问。
  放在「需求五问」之后，不会挤掉需求挖掘。
- **判分**（`admin/src/mock/scoreEngine.ts`）：每条被问过的问答对，按「匹配关键词」是否出现在
  导购整场话术里算覆盖度（长关键词按 4 字滑窗、忽略空白，容忍换说法）。
  覆盖度低会扣「产品知识」分并在问题清单里生成一条「答漏」；覆盖度高则进优点。
  报告新增 `qaChecks` 字段，报告页有「知识问答核对」表（问题 / 覆盖度 / 答到 / 漏掉 / 标准答案 / 出处）。
- 实时语音会话（`admin/src/server/voice-session.ts`）与后台演示训练共用同一套引擎，改动同时生效。

### 踩坑记录

- **服务进程里派生 python 子进程不稳定**：`/docs/parse`、`/qa/generate`、`/reindex` 最初用
  `subprocess.run` 跑脚本，实测子进程静默退出码 5（无 stdout/stderr），同一脚本在命令行跑正常。
  已改为在服务自己的事件循环里跑（`parse_all` 走 executor，`gen_qa.generate` / `ingest.run` 直接 await）。
- **去重归一化不能用 `\W`**：JS 的 `\w` 不含中文，`replace(/[\s\W]+/g,'')` 会把所有中文问题归一成空串，
  导致任何新问题都被判为「重复」。改用 `/[\s\p{P}\p{S}]+/gu`。
- **RAG 服务的查询参数要 URL 解码**：`/qa/pairs?status=已通过` 最初按原始串比较，筛选永远为空。
