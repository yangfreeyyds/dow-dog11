# 实时语音对话服务（LiveKit Agents）

导购陪练的**实时语音对话**底座：WebRTC 双向音频 + VAD 断句 + 流式识别 + 可插话打断。

## 架构

```
导购端 H5（uni-app + livekit-client）
   │  WebRTC 音频上下行
   ▼
LiveKit Server（voice/bin/livekit-server.exe，127.0.0.1:7880）
   │
   ▼
Agent（voice/agent，Python + livekit-agents 1.9.1）
   ├─ VAD        Silero（本地 ONNX）
   ├─ 轮次检测   turn-detector-v1-mini（本地；云端 401 时自动降级）
   ├─ ASR        雅迪网关 qwen3-asr-flash（agent/yadea_stt.py）
   ├─ 台词       Next 后端 /api/voice/turn（确定性规则引擎 + LLM 口吻改写）
   └─ TTS        本地 sherpa-onnx MeloTTS（agent/tts_local.py），失败降级 edge-tts
```

**教学口径不依赖大模型**：顾客说什么由后端规则引擎决定（`admin/src/server/voice-session.ts`
复用 `mock/customerEngine` + `scoreEngine`），LLM 只负责改写口吻，校验不通过就原样用脚本台词。
评分、红线判定全部在后端本地完成。

## 启动

```bash
# 1) LiveKit server
cd voice/bin && ./livekit-server.exe --config ../livekit.yaml

# 2) 后端（Next，含 /api/voice/{token,turn,finish}）
cd admin && npm run start            # 8787

# 3) 语音 agent（工作目录必须是 voice/，本地 TTS 模型用相对路径）
cd voice && .venv/Scripts/python.exe -m agent.main dev
```

导购端训练页点「🎧 实时语音对话（可插话）」即可开始；结束会自动生成报告并写入共享成绩库。

## 目录

| 路径 | 说明 |
|---|---|
| `bin/livekit-server.exe` | LiveKit server v1.13.11（Windows 官方二进制，无需 docker） |
| `livekit.yaml` | 端口 7880/7881、RTC 端口段、API 密钥 |
| `agent/main.py` | AgentServer 入口：房间配置解析、事件循环、data channel 文本同步 |
| `agent/yadea_stt.py` | 雅迪网关 ASR 插件（`chat/completions` + `input_audio` + data URL） |
| `agent/tts_local.py` | 本地 TTS（sherpa-onnx + vits-melo-tts-zh_en） |
| `agent/tts_provider.py` | TTS 工厂：`TTS_ENGINE=local`（默认）/ `edge`；本地不可用自动降级 |
| `models/vits-melo-tts-zh_en/` | 本地 TTS 模型（167 MB，MIT） |
| `agents-upstream/` | LiveKit Agents 官方仓库（参考用，未改动） |

## 关键踩坑

1. **雅迪网关 ASR 格式**：`/v1/audio/transcriptions`（multipart）返回 500 `not implemented`、
   `audio_url` 500、纯 base64 400。唯一可行是 `POST /v1/chat/completions` +
   `messages[0].content=[{type:'input_audio',input_audio:{data:'data:audio/wav;base64,...'}}]`。
2. **`session.on()` 不能注册 async 回调** —— 必须同步回调 + `asyncio.create_task`。
3. **本地 TTS 模型路径不能含中文** —— kaldifst 读不了非 ASCII 绝对路径（本项目路径有「AL陪练」），
   所以模型用相对路径，`main.py` 启动时 `os.chdir` 到 `voice/`。
4. **TTS 合成必须放线程** —— 同步合成会阻塞事件循环 1–2 秒，插话和音频都会卡顿；
   用 `asyncio.to_thread(engine.generate, ...)`。
5. **Chrome 假麦克风只认 WAV** —— `--use-file-for-fake-audio-capture` 喂 MP3 会是静音
   （表现为 ASR 返回 `empty:true` 但 WAV 头和长度都正常）。无 ffmpeg 时可用
   `.probe/mp3-to-wav.mjs` 借浏览器 `decodeAudioData` + `OfflineAudioContext` 转 16kHz WAV。

## 关于 CosyVoice

原计划用 CosyVoice 3（`QwenAudio/CosyVoice`，Apache-2.0），本机不可行：

- 依赖 `torch==2.3.1` / `numpy==1.26.4`，**均不支持 Python 3.13**（当前环境 3.13.14），需另建 3.10/3.11 环境；
- 模型 3–4 GB，推理需 3–4 GB 内存；本机 15.9 GB 总量长期只剩 1.2–2 GB 可用（多服务并发）；
- `pip` 安装大包会被系统 OOM 杀掉（改用 `uv` 可缓解，但内存总量不够跑推理）。

因此本地 TTS 改用 **sherpa-onnx + MeloTTS 中英模型**（MIT，167 MB，纯 CPU，RTF ≈ 0.43），
同样满足「本地模型、不依赖网关密钥」。要换 CosyVoice 需在内存 ≥ 8 GB 空闲、
Python 3.10/3.11 的机器上部署，届时只需新增 `agent/tts_cosyvoice.py` 并在
`tts_provider.py` 里注册即可，其余链路不用改。

## 已验证（2026-12-05）

- 浏览器（Edge 无头 + 390×844 + 假麦克风喂真实语音）加入房间 → VAD 断句 → ASR 识别
  → 后端出台词 → 本地 TTS 回传播放 → 聊天区实时同步文本，控制台无报错。
- 识别到顾客回复约 **1.0–1.3 秒**；多轮连续对话稳定（每轮台词符合人设与剧本）。
- 后端 `/api/voice/token`、`/turn`、`/finish` 全通；红线判定（如「承诺绝对续航」「最低价」）
  与评分口径与原有文本对话完全一致，成绩写入共享云数据库。
- **未验证**：真机（iOS Safari / 安卓）WebRTC 通话质量；公网部署（WebRTC 需 ICE/TURN）。
