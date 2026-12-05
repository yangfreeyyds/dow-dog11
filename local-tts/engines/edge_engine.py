"""
Edge Neural 引擎适配器（云端对照引擎）

用于和本地 Kokoro 做 A/B 对比：音质最稳，但依赖网络、有 300-800ms 固定延迟。
陪练场景里可作为「离线兜底」或「高音质模式」。
"""
from __future__ import annotations

import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Iterator

import numpy as np

SAMPLE_RATE = 24000

# 适合导购陪练的中文音色（微软 Neural）
EDGE_VOICES = [
    {"id": "zh-CN-XiaoxiaoNeural", "label": "晓晓（女·温和）", "gender": "female"},
    {"id": "zh-CN-XiaoyiNeural", "label": "晓伊（女·年轻）", "gender": "female"},
    {"id": "zh-CN-XiaomoNeural", "label": "晓墨（女·沉稳）", "gender": "female"},
    {"id": "zh-CN-XiaoruiNeural", "label": "晓睿（女·成熟）", "gender": "female"},
    {"id": "zh-CN-XiaoxuanNeural", "label": "晓萱（女·干练）", "gender": "female"},
    {"id": "zh-CN-YunxiNeural", "label": "云希（男·青年）", "gender": "male"},
    {"id": "zh-CN-YunjianNeural", "label": "云健（男·浑厚）", "gender": "male"},
    {"id": "zh-CN-YunyangNeural", "label": "云扬（男·播音）", "gender": "male"},
    {"id": "zh-CN-YunxiaNeural", "label": "云夏（男·少年）", "gender": "male"},
    {"id": "zh-CN-YunzeNeural", "label": "云泽（男·磁性）", "gender": "male"},
    # 方言：南方门店真实感更强
    {"id": "zh-CN-liaoning-XiaobeiNeural", "label": "小北（东北话）", "gender": "female"},
    {"id": "zh-CN-shaanxi-XiaoniNeural", "label": "小妮（陕西话）", "gender": "female"},
]


class EdgeEngine:
    name = "edge"
    display = "Edge Neural（云端对照）"

    def __init__(self) -> None:
        self.ready = self._check()
        self.error = None if self.ready else "未安装 edge-tts（pip install edge-tts）"

    @staticmethod
    def _check() -> bool:
        try:
            subprocess.run(
                [sys.executable, "-m", "edge_tts", "--help"],
                capture_output=True, timeout=15, check=True,
            )
            return True
        except Exception:
            return False

    def voices(self) -> list[dict]:
        return [
            {**v, "engine": self.name, "lang": "zh-CN"}
            for v in EDGE_VOICES
        ]

    def info(self) -> dict:
        return {
            "name": self.name,
            "display": self.display,
            "ready": self.ready,
            "voices": len(EDGE_VOICES),
            "sample_rate": SAMPLE_RATE,
            "error": self.error,
            "note": "依赖网络；作为音质基线对照",
        }

    def synthesize(self, text: str, voice: str, speed: float = 1.0) -> tuple[np.ndarray, int]:
        """走 edge-tts CLI 出 mp3，再解码成波形。"""
        if not self.ready:
            raise RuntimeError("edge 引擎不可用")
        clean = re.sub(r"\s+", " ", str(text or "")).strip()
        if not clean:
            raise ValueError("缺少要合成的文本")

        import tempfile
        with tempfile.TemporaryDirectory() as td:
            mp3 = Path(td) / "out.mp3"
            # edge-tts 的 rate 用百分比字符串
            pct = int(round((speed - 1.0) * 100))
            rate = f"{pct:+d}%"
            cmd = [
                sys.executable, "-m", "edge_tts",
                "--voice", voice, "--text", clean,
                "--rate", rate, "--write-media", str(mp3),
            ]
            r = subprocess.run(cmd, capture_output=True, timeout=45)
            if r.returncode != 0 or not mp3.exists():
                raise RuntimeError(f"edge-tts 失败：{r.stderr.decode('utf-8', 'ignore')[:200]}")
            audio, sr = _decode_mp3(mp3)
        return audio, sr

    def stream(self, text: str, voice: str, speed: float = 1.0) -> Iterator[np.ndarray]:
        audio, _sr = self.synthesize(text, voice, speed)
        yield audio


def _decode_mp3(path: Path) -> tuple[np.ndarray, int]:
    """优先用 ffmpeg 解码；没有则退到 torchaudio。"""
    import shutil
    if shutil.which("ffmpeg"):
        import subprocess as sp
        r = sp.run(
            ["ffmpeg", "-v", "quiet", "-i", str(path), "-f", "f32le",
             "-acodec", "pcm_f32le", "-ar", "24000", "-ac", "1", "-"],
            capture_output=True, check=True,
        )
        return np.frombuffer(r.stdout, dtype=np.float32), 24000

    import torchaudio
    wav, sr = torchaudio.load(str(path))
    if wav.shape[0] > 1:
        wav = wav.mean(dim=0, keepdim=True)
    return wav.squeeze(0).numpy().astype(np.float32), sr


engine = EdgeEngine()