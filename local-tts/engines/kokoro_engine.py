"""
Kokoro 引擎适配器（本地主力 TTS）

特点：82M 参数、CPU 可跑、中文 100+ 音色、首字延迟低。
模型与音色全部从本地文件加载，不联网（HF_HUB_OFFLINE=1）。
"""
from __future__ import annotations

import os
import re
import time
import threading
from pathlib import Path
from typing import Iterator

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "models" / "kokoro"
SAMPLE_RATE = 24000

_FEMALE = "女声"
_MALE = "男声"


def _label(voice_id: str) -> str:
    """把 zf_001 这类编号转成可读标签。"""
    kind = _FEMALE if voice_id.startswith("zf") else _MALE
    num = voice_id.split("_")[-1]
    return f"{kind} {num}"


class KokoroEngine:
    name = "kokoro"
    display = "Kokoro 82M（本地）"

    def __init__(self) -> None:
        self._km = None
        self._pipe = None
        self._lock = threading.Lock()
        self._voices: list[dict] = []
        self._ready = False
        self.load_error: str | None = None

    # ---------------- 生命周期 ----------------
    def load(self) -> None:
        """懒加载：服务启动不阻塞，首次合成时再载入。"""
        if self._ready:
            return
        with self._lock:
            if self._ready:
                return
            from kokoro import KModel, KPipeline

            t0 = time.time()
            self._km = KModel(
                config=str(MODEL_DIR / "config.json"),
                model=str(MODEL_DIR / "kokoro-v1_1-zh.pth"),
            )
            self._pipe = KPipeline(lang_code="z", model=self._km)
            self._scan_voices()
            self._ready = True
            self.load_ms = round((time.time() - t0) * 1000)

    def _scan_voices(self) -> None:
        vs = sorted(p.stem for p in (MODEL_DIR / "voices").glob("*.pt"))
        out = []
        for v in vs:
            gender = "female" if v.startswith("zf") else "male"
            out.append({
                "id": v,
                "engine": self.name,
                "label": _label(v),
                "gender": gender,
                "lang": "zh-CN",
                "path": str(MODEL_DIR / "voices" / f"{v}.pt"),
            })
        self._voices = out

    # ---------------- 查询 ----------------
    def voices(self) -> list[dict]:
        if not self._ready:
            self._scan_voices()
        return self._voices

    def info(self) -> dict:
        return {
            "name": self.name,
            "display": self.display,
            "ready": self._ready,
            "voices": len(self._voices) if self._voices else len(list((MODEL_DIR / "voices").glob("*.pt"))),
            "sample_rate": SAMPLE_RATE,
            "load_ms": getattr(self, "load_ms", None),
            "error": self.load_error,
        }

    # ---------------- 合成 ----------------
    @staticmethod
    def _normalize(text: str) -> str:
        """清洗文本：去掉会让音素转换出错的符号，压平空白。"""
        t = str(text or "")
        t = re.sub(r"[*#`_~<>\[\]{}|\\^]", "", t)          # markdown 符号
        t = re.sub(r"[ \t\u3000]+", " ", t)                # 连续空白
        t = re.sub(r"\n{2,}", "\n", t)
        return t.strip()

    def synthesize(self, text: str, voice: str, speed: float = 1.0) -> tuple[np.ndarray, int]:
        """整句合成，返回 (float32 波形, 采样率)。"""
        self.load()
        clean = self._normalize(text)
        if not clean:
            raise ValueError("缺少要合成的文本")
        if len(clean) > 600:
            raise ValueError("单次合成文本过长（上限 600 字，长文请分段）")

        vp = MODEL_DIR / "voices" / f"{voice}.pt"
        if not vp.exists():
            raise ValueError(f"未知音色：{voice}")

        chunks: list[np.ndarray] = []
        with self._lock:  # KPipeline 非线程安全，串行化
            for _gs, _ps, audio in self._pipe(clean, voice=str(vp), speed=speed):
                arr = audio.numpy() if hasattr(audio, "numpy") else np.asarray(audio)
                chunks.append(arr.astype(np.float32, copy=False))
        if not chunks:
            raise RuntimeError("合成返回空音频")
        return np.concatenate(chunks), SAMPLE_RATE

    def stream(self, text: str, voice: str, speed: float = 1.0) -> Iterator[np.ndarray]:
        """分段流式合成：按标点切句，前端可边收边播，显著降低首字延迟。"""
        self.load()
        clean = self._normalize(text)
        if not clean:
            raise ValueError("缺少要合成的文本")
        vp = MODEL_DIR / "voices" / f"{voice}.pt"
        if not vp.exists():
            raise ValueError(f"未知音色：{voice}")
        for seg in _split_sentences(clean):
            with self._lock:
                for _gs, _ps, audio in self._pipe(seg, voice=str(vp), speed=speed):
                    arr = audio.numpy() if hasattr(audio, "numpy") else np.asarray(audio)
                    yield arr.astype(np.float32, copy=False)
            yield np.zeros(0, dtype=np.float32)  # 段间分隔标记


def _split_sentences(text: str) -> list[str]:
    """
    按中文标点切句，短句合并。

    关键：逗号也切。长句（带多个逗号）若只按句号切，会整句一次性合成，
    首字延迟从 400ms 涨到 2.7s；按逗号切能让首段先出声。
    合并阈值保证每段不至于太碎，避免语调断裂。
    """
    parts = re.split(r"(?<=[。！？；，、!?;,\n])", text)
    out: list[str] = []
    buf = ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        buf += p
        if len(buf) >= 12:  # 太短的句子合并，语气更自然
            out.append(buf)
            buf = ""
    if buf:
        out.append(buf)
    return out or [text]


def split_sentences(text: str) -> list[str]:
    """公开别名：供 server 层按句分段用。"""
    return _split_sentences(text)


engine = KokoroEngine()