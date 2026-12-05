"""
雅迪网关 ASR 插件（qwen3-asr-flash）—— LiveKit Agents STT 实现。

网关调用格式（实测结论，勿改）：
  POST {base}/chat/completions
  messages[0].content = [{ "type": "input_audio", "input_audio": { "data": "data:audio/wav;base64,..." } }]

  * /v1/audio/transcriptions（multipart）返回 500 not implemented
  * audio_url 形式返回 500
  * 纯 base64（不带 data: 前缀）返回 400

本插件是非流式（整段）识别；配合 livekit.agents.stt.StreamAdapter + Silero VAD
即可获得「VAD 断句 → 整段送识别」的流式体验。
"""

from __future__ import annotations

import base64
import io
import os
import wave

import aiohttp
import numpy as np
from livekit import rtc
from livekit.agents import stt, utils
from livekit.agents.types import APIConnectOptions, NOT_GIVEN, NotGivenOr

TARGET_RATE = 16000


def frame_to_wav_base64(frame: rtc.AudioFrame) -> str:
    """AudioFrame（任意采样率/声道）→ 16kHz 单声道 16bit WAV 的 base64。"""
    pcm = np.frombuffer(frame.data, dtype=np.int16)
    if frame.num_channels > 1:
        pcm = pcm.reshape(-1, frame.num_channels).mean(axis=1).astype(np.int16)
    if frame.sample_rate != TARGET_RATE and len(pcm) > 1:
        n = max(1, int(len(pcm) * TARGET_RATE / frame.sample_rate))
        x_old = np.linspace(0.0, 1.0, len(pcm), endpoint=False)
        x_new = np.linspace(0.0, 1.0, n, endpoint=False)
        pcm = np.interp(x_new, x_old, pcm.astype(np.float32)).astype(np.int16)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(TARGET_RATE)
        w.writeframes(pcm.tobytes())
    return base64.b64encode(buf.getvalue()).decode("ascii")


class YadeaSTT(stt.STT):
    def __init__(
        self,
        *,
        base_url: str | None = None,
        api_key: str | None = None,
        model: str | None = None,
        timeout: float = 30.0,
    ) -> None:
        super().__init__(
            capabilities=stt.STTCapabilities(
                streaming=False,
                interim_results=False,
                diarization=False,
                offline_recognize=True,
            )
        )
        self._base = (base_url or os.environ["YADEA_API_BASE"]).rstrip("/")
        self._key = api_key or os.environ["YADEA_API_KEY"]
        self._model = model or os.environ.get("YADEA_ASR_MODEL", "qwen3-asr-flash")
        self._timeout = timeout
        self._session: aiohttp.ClientSession | None = None

    @property
    def model(self) -> str:
        return self._model

    @property
    def provider(self) -> str:
        return "yadea-gateway"

    def _ensure_session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            self._session = aiohttp.ClientSession(
                timeout=aiohttp.ClientTimeout(total=self._timeout)
            )
        return self._session

    async def aclose(self) -> None:
        if self._session and not self._session.closed:
            await self._session.close()
        self._session = None

    async def _recognize_impl(
        self,
        buffer: utils.AudioBuffer,
        *,
        language: NotGivenOr[str] = NOT_GIVEN,
        conn_options: APIConnectOptions,
    ) -> stt.SpeechEvent:
        frame = utils.merge_frames(buffer)
        data_url = f"data:audio/wav;base64,{frame_to_wav_base64(frame)}"
        payload = {
            "model": self._model,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {"type": "input_audio", "input_audio": {"data": data_url}}
                    ],
                }
            ],
        }
        session = self._ensure_session()
        async with session.post(
            f"{self._base}/chat/completions",
            json=payload,
            headers={
                "Authorization": f"Bearer {self._key}",
                "Content-Type": "application/json",
            },
        ) as resp:
            body = await resp.json()
            if resp.status != 200:
                raise RuntimeError(
                    f"雅迪 ASR 失败 status={resp.status} body={str(body)[:300]}"
                )

        text = _extract_text(body).strip()
        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language="zh", text=text)],
        )


def _extract_text(body: dict) -> str:
    """兼容 OpenAI 风格与部分网关直接返回 {text: ...} 的两种形态。"""
    if isinstance(body.get("text"), str):
        return body["text"]
    try:
        content = body["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            part.get("text", "") for part in content if isinstance(part, dict)
        )
    return ""
