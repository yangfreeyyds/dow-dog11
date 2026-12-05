"""
TTS 插件（LiveKit Agents）。

提供两种实现，由 `create_tts()` 按环境变量 TTS_ENGINE 选择：
  * cosyvoice —— 本地 CosyVoice 3（Apache-2.0），音色自然、可克隆；见 tts_cosyvoice.py
  * edge      —— edge-tts（免密钥、零显存），作为本地模型未就绪时的降级方案

两者都实现 tts.TTS + ChunkedStream，输出 MP3/WAV 原始字节交给 AudioEmitter 解码。
"""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterable

import edge_tts
from livekit.agents import tts
from livekit.agents.types import APIConnectOptions, DEFAULT_API_CONNECT_OPTIONS

DEFAULT_VOICE = os.environ.get("TTS_DEFAULT_VOICE", "zh-CN-YunxiNeural")
EDGE_SAMPLE_RATE = 24000


class EdgeTTS(tts.TTS):
    """edge-tts 实现：免密钥、无需 GPU，作为 CosyVoice 的降级/对照。"""

    def __init__(self, *, voice: str | None = None, rate: str = "+0%") -> None:
        super().__init__(
            capabilities=tts.TTSCapabilities(streaming=False, aligned_transcript=False),
            sample_rate=EDGE_SAMPLE_RATE,
            num_channels=1,
        )
        self._voice = voice or DEFAULT_VOICE
        self._rate = rate

    @property
    def model(self) -> str:
        return "edge-tts"

    @property
    def provider(self) -> str:
        return "edge"

    def synthesize(
        self, text: str, *, conn_options: APIConnectOptions = DEFAULT_API_CONNECT_OPTIONS
    ) -> tts.ChunkedStream:
        return _EdgeChunkedStream(tts=self, input_text=text, conn_options=conn_options)


class _EdgeChunkedStream(tts.ChunkedStream):
    async def _run(self, output_emitter: tts.AudioEmitter) -> None:
        tts_impl: EdgeTTS = self._tts  # type: ignore[assignment]
        request_id = uuid.uuid4().hex
        output_emitter.initialize(
            request_id=request_id,
            sample_rate=EDGE_SAMPLE_RATE,
            num_channels=1,
            mime_type="audio/mp3",
        )
        communicate = edge_tts.Communicate(
            self.input_text, tts_impl._voice, rate=tts_impl._rate
        )
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio" and chunk.get("data"):
                output_emitter.push(chunk["data"])


def create_tts() -> tts.TTS:
    """按 TTS_ENGINE 选择 TTS；本地模型不可用时自动降级到 edge-tts，保证对话不中断。"""
    engine = (os.environ.get("TTS_ENGINE") or "local").strip().lower()
    if engine in ("local", "cosyvoice"):
        try:
            from .tts_local import LocalTTS

            return LocalTTS()
        except Exception as exc:  # noqa: BLE001 - 任何加载失败都降级
            import logging

            logging.getLogger("voice.tts").warning(
                "本地 TTS 不可用，降级到 edge-tts：%s", exc
            )
    return EdgeTTS()
