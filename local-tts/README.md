# 本地 TTS 服务（导购陪练 · 混合架构）

导购陪练的语音链路是混合的：

```
学员说话 ──► ASR（线上 · 雅迪网关 qwen3-asr-flash）
                    │
                    ▼
              LLM 改写（线上 · deepseek-v4-flash）
                    │
                    ▼
              TTS（本地 · 本目录）  ◄── 你在这里
                    │
                    ▼
                  播放
```

ASR、LLM 走线上，只有发声放本地。这样做的理由很直接：**TTS 是整条链路里唯一需要"秒回"的环节**，放本地能把这一段从 1.9s 压到 0.7s，而且断网也能出声。

---

## 一、已装好的东西

### 引擎

| 引擎             | 定位        | 音色            | 实测延迟        | 依赖       |
| -------------- | --------- | ------------- | ----------- | -------- |
| **Kokoro 82M** | 主力（本地）    | **100 个中文音色** | 367–1288ms  | 纯本地，离线可用 |
| Edge Neural    | 对照/兜底（云端） | 12 个          | 1884–2699ms | 需要网络     |

Kokoro 是 82M 参数的小模型，音色文件每个只 512KB，总共 100 个中文音色（55 女 / 45 男），全部已下载到 `models/kokoro/voices/`。

### 实测数据

| 文本长度    | 合成耗时   | 音频时长  | RTF |
| ------- | ------ | ----- | --- |
| 短句 8 字  | 367ms  | 2.25s | 6.1 |
| 中句 22 字 | 714ms  | 4.85s | 6.8 |
| 长句 45 字 | 1288ms | 7.90s | 6.1 |

RTF（实时率）= 音频时长 ÷ 合成耗时，大于 1 就比实时快。**现在是 6 倍以上**，意思是说 1 秒能生成 6 秒的话，陪练完全不卡。

同样这段长句，Edge 云端要 2699ms，本地 1288ms，**快 2 倍多**。短句差距更明显。

### 长句的第一个字

整句合成 45 字要 1.3–2.2s，但陪练最怕"半天不开口"。所以做了按句分段：

```
整句一次性合成：  ────────── 2200ms ──────────► 出声
按句分段：        700ms ► 出声，后面边播边取
```

首字延迟从 2.2s 降到 0.7s。学员端已经用上了（`speakSegmented`，长句自动启用）。

---

## 二、克隆后怎么装

仓库里只放源码（71K），**模型和虚拟环境不入库**。克隆后按下面三步装好：

### 1. 建环境

```bash
cd local-tts
py -3.10 -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements.txt -i https://pypi.tuna.tsinghua.edu.cn/simple
```

> 用国内源。官方源装 torch 只有 153KB/s，清华源 16MB/s，差 100 倍。

### 2. 下模型（363MB，走 hf-mirror 约 1 分钟）

```bash
cd local-tts
./.venv/Scripts/python.exe download_models.py
```

脚本会自动下：模型权重 327MB + config.json + 100 个中文音色（每个 512KB）。

如果只想手动验证网络通不通：

```bash
curl -sI https://hf-mirror.com/hexgrad/Kokoro-82M-v1.1-zh/resolve/main/kokoro-v1_1-zh.pth | head -3
```

### 3. 启动

```bash
./.venv/Scripts/python.exe server.py
```

启动会自动预热（加载模型 + 试合成一句），所以第一个真实请求不会等 1.5 秒。

---

## 三、怎么用

### 启动

```bash
cd local-tts
./.venv/Scripts/python.exe server.py
```

或者双击 `start.bat`。

启动后会自动预热（加载模型 + 跑一句），所以第一个真实请求不会等 1.5 秒。

**试听台：<http://127.0.0.1:9880/>**

打开就能直接在浏览器里对比 112 个音色、调语速、看每次合成的耗时和 RTF。这是你测试音色最快的方式。

### 命令行测

```bash
./.venv/Scripts/python.exe test_client.py
```

输出示例：

```
服务版本 1.0.0 · 默认引擎 kokoro
  ✓ kokoro   100 音色
  ✓ edge      12 音色
[kokoro] 216KB · 合成668ms · 端到端691ms · 4.62s音频 · RTF 6.9
[edge]   229KB · 合成1884ms · 端到端1903ms · 4.90s音频 · RTF 2.6
[cache]  hit · 2ms
[voices] 共 112 个（女 62 / 男 50）
```

---

## 三、接口

| 方法   | 路径                    | 说明                                              |
| ---- | --------------------- | ----------------------------------------------- |
| GET  | `/health`             | 引擎状态、显存、统计                                      |
| GET  | `/voices`             | 音色清单，支持 `?engine=` `?gender=`                   |
| POST | `/tts`                | `{text, voice?, engine?, speed?}` → `audio/wav` |
| GET  | `/speak?text=&voice=` | 同上，浏览器可直接播                                      |
| POST | `/tts/split`          | 按句切分，返回多段 base64 WAV（小程序用）                      |
| POST | `/tts/stream`         | 二进制流式帧（Web 端首字最快）                               |

`/tts` 响应头带诊断信息，排查延迟很方便：

```
X-Engine: kokoro        # 实际用的引擎
X-Voice: zf_001         # 实际用的音色
X-Synth-Ms: 714         # 纯合成耗时
X-Duration: 4.85        # 音频时长
X-RTF: 6.8              # 实时率
X-Cache: hit|miss       # 是否命中缓存
```

### 调用示例

```bash
curl -X POST http://127.0.0.1:9880/tts \
  -H "Content-Type: application/json" \
  -d '{"text":"这款车续航八十公里","voice":"zf_001"}' \
  --output out.wav
```

---

## 四、音色怎么挑

100 个音色光看编号没用，得听。三个办法：

1. **试听台**（推荐）—— 打开 <http://127.0.0.1:9880/>，筛选男女声，逐个点"试听"，页面上有耗时数据
2. **批量样本** —— `samples/` 目录有 24 个代表性音色的现成 WAV，直接用播放器听
3. **批量生成** —— 想要哪些音色的样本，改 `gen_samples.py` 里的 `LIMIT` 再跑

男声低音区适合"顾客异议"（显得有压迫感），女声高音区适合"温和询问"。陪练是让学员扮演顾客，所以**顾客音色比导购音色更重要**——学员听的是顾客，自己说的是导购。

`samples/` 里用的是真实陪练台词，比"你好世界"更能判断音色合不合适。

---

## 五、和主项目的关系

已经接好了，不用你再改代码：

**服务端**（`admin/src/server/voice.ts`）

- TTS 优先走本地 `http://127.0.0.1:9880`
- 本地不可达 → **静默降级到 edge-tts**，陪练不会断音
- 5 秒内复用探测结果，不会每次请求都打 `/health`
- 本地恢复后自动切回来（已实测双向切换）

**接口层**（`admin/src/app/api/tts/route.ts`）

- 透传 `speed`，响应头带 `X-TTS-Engine`
- `Content-Type` 按实际返回（本地 WAV / 云端 MP3）

**前端**（`admin/src/api/client.ts`、`guide/src/utils/api.ts`）

- `tts()` 现在返回 `{ buffer, mime, engine }` 而不是裸 ArrayBuffer
- 学员端按真实 MIME 构造 Blob（之前写死 `audio/mpeg`，接本地 WAV 会播不出来，这个坑已经填了）

**配置**（`admin/.env` 或环境变量）

```bash
LOCAL_TTS_URL=http://127.0.0.1:9880   # 默认就是这个
LOCAL_TTS_URL=off                      # 强制只用云端
TTS_DEFAULT_VOICE=zf_001               # 默认音色
```

---

## 六、踩过的坑

**1. PyTorch 装 CUDA 版是浪费时间**  
机器是 RTX 5060（Blackwell sm_120），理论上要用 cu128 版。但官方源速度只有 153KB/s，2.6GB 要下几小时。而 Kokoro 只有 82M 参数，**CPU 跑 RTF 就有 6**，根本不需要 GPU。最后用清华源装 CPU 版，1 分半装完，速度还比云端快 2 倍。

**2. 模型会强制联网**  
`KModel(repo_id=...)` 会去打 huggingface.co，国内直接 SSL 失败。必须显式传 `config=` 和 `model=` 本地路径，再设 `HF_HUB_OFFLINE=1`。

**3. 音色文件要单独下**  
模型权重 313MB 里不含音色，`voices/` 下每个 `.pt` 要单独下（512KB × 100）。

**4. 中文 G2P 必须装 misaki[zh]**  
不装的话汉字进不去，Kokoro 只认音素。装了之后转换正确，比如"您好"→`ni↗nxau↓`，声调标记都在。

**5. 前端写死 audio/mpeg**  
本地返回 WAV，学员端原来把 MIME 写死成 MP3，浏览器解不出来。改成读响应头。

---

## 七、还能怎么扩

服务设计成了插件式，加引擎只需要在 `engines/` 下写一个类，实现 `voices()` / `synthesize()` / `info()`，然后在 `server.py` 的 `ENGINES` 字典里挂一行。

值得考虑的下一步：

- **CosyVoice 2**（阿里，0.5B）—— 音质比 Kokoro 好，支持音色克隆（录 3 秒就能模仿），但要 GPU，8GB 显存跑得动
- **GPT-SoVITS** —— 中文克隆效果最好，同样需要 GPU，模型更大
- **Piper** —— CPU 极速，音质一般，适合低配终端本地部署

如果后面要做"克隆真实导购的声音"，那就得走 CosyVoice 或 GPT-SoVITS 了。8GB 显存跑这两个都够，要不要上我再帮你配。

---

## 目录

```
local-tts/
├── server.py              # 主服务（FastAPI）
├── engines/
│   ├── kokoro_engine.py   # 本地主力引擎
│   └── edge_engine.py     # 云端对照引擎
├── models/kokoro/         # 模型 313MB + 100 个音色
├── samples/               # 24 个代表性音色试听样本
├── static/index.html      # 试听台
├── gen_samples.py         # 批量生成试听样本
├── test_client.py         # 冒烟测试
├── start.bat              # 一键启动
├── requirements.txt
└── .venv/                 # Python 3.10 虚拟环境
```
