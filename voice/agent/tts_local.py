"""
本地 TTS 插件（sherpa-onnx + MeloTTS 中英模型，MIT 许可）。

为什么不是 CosyVoice：CosyVoice 3 依赖 torch==2.3.1 / numpy==1.26.4（均不支持 Python 3.13），
需另建 3.10/3.11 环境，且模型 3–4 GB、推理需 3–4 GB 内存 —— 本机可用内存长期不足 2 GB。
sherpa-onnx 走 ONNX Runtime，纯 CPU 即可，模型 167 MB，内存占用几百 MB，适合本机常驻。

模型目录：voice/models/vits-melo-tts-zh_en（k2-fsa/sherpa-onnx tts-models）
"""

from __future__ import annotations

import asyncio
import os
import uuid
from pathlib import Path

import numpy as np
import sherpa_onnx
from livekit.agents import tts
from livekit.agents.types import APIConnectOptions, DEFAULT_API_CONNECT_OPTIONS

MODEL_DIR = Path(os.environ.get("LOCAL_TTS_MODEL_DIR") or "models/vits-melo-tts-zh_en")
SPEED = float(os.environ.get("LOCAL_TTS_SPEED") or "1.0")
SAMPLE_RATE = 44100

_tts_engine: sherpa_onnx.OfflineTts | None = None


def _load() -> sherpa_onnx.OfflineTts:
    """单例加载：模型只初始化一次，避免每次合成都读盘。

    注意：kaldifst 读不了含中文的绝对路径（本项目路径里有「AL陪练」），
    因此模型目录用相对路径，并要求进程工作目录为 voice/（main.py 启动时已 chdir）。
    """
    global _tts_engine
    if _tts_engine is not None:
        return _tts_engine

    d = MODEL_DIR
    if not (d / "model.onnx").exists():
        raise FileNotFoundError(
            f"本地 TTS 模型不存在：{d.resolve()}（请在 voice/ 目录下启动，或设置 LOCAL_TTS_MODEL_DIR）"
        )

    rule_fsts = ",".join(
        str(d / f) for f in ("date.fst", "number.fst", "phone.fst", "new_heteronym.fst")
        if (d / f).exists()
    )
    cfg = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            vits=sherpa_onnx.OfflineTtsVitsModelConfig(
                model=str(d / "model.onnx"),
                lexicon=str(d / "lexicon.txt"),
                tokens=str(d / "tokens.txt"),
            ),
            provider="cpu",
            num_threads=2,
            debug=False,
        ),
        rule_fsts=rule_fsts,
        max_num_sentences=1,
    )
    if not cfg.validate():
        raise RuntimeError("本地 TTS 配置无效")
    _tts_engine = sherpa_onnx.OfflineTts(cfg)
    return _tts_engine


class LocalTTS(tts.TTS):
    """本地离线 TTS：不出网、不依赖任何网关密钥。"""

    def __init__(self) -> None:
        super().__init__(
            capabilities=tts.TTSCapabilities(streaming=False, aligned_transcript=False),
            sample_rate=SAMPLE_RATE,
            num_channels=1,
        )
        _load()

    @property
    def model(self) -> str:
        return "vits-melo-tts-zh_en"

    @property
    def provider(self) -> str:
        return "sherpa-onnx-local"

    def synthesize(
        self, text: str, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS
    ) -> tts.ChunkedStream:
        return _LocalChunkedStream(tts=self, input_text=text, conn_options=conn_options)


class _LocalChunkedStream(tts.ChunkedStream):
    async def _run(self, output_emitter: tts.AudioEmitter) -> None:
        engine = _load()
        # 合成是 CPU 密集同步调用，放线程里跑，避免阻塞事件循环（否则插话/音频会卡顿）
        audio = await asyncio.to_thread(
            engine.generate, self.input_text, 0, SPEED
        )
        samples = np.asarray(audio.samples, dtype=np.float32)
        pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16).tobytes()

        output_emitter.initialize(
            request_id=uuid.uuid4().hex,
            sample_rate=audio.sample_rate,
            num_channels=1,
            mime_type="audio/pcm",
        )
        # 分块推送，避免一次性把整段音频塞进缓冲区
        chunk = 4096
        for i in range(0, len(pcm), chunk):
            output_emitter.push(pcm[i : i + chunk])
