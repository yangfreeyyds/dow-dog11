"""
本地 TTS 服务（导购陪练 · 混合架构的本地发声侧）

    ASR  → 线上（雅迪网关 qwen3-asr-flash）
    LLM  → 线上
    TTS  → 本地（本服务）

对外只暴露一套协议，内部可挂多个引擎：
    GET  /              试听台（浏览器直接对比音色）
    GET  /health        健康检查 + 引擎状态
    GET  /engines       引擎清单
    GET  /voices        音色清单（可按 engine 过滤）
    POST /tts           {text, voice?, engine?, speed?} → audio/wav
    GET  /speak?text=&voice=  同上，便于浏览器直接播放
    POST /tts/stream    流式返回（按句切分，低首字延迟）

启动：
    ./.venv/Scripts/python.exe server.py
"""
from __future__ import annotations

import io
import re
import time
from typing import Any

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, Response

import engines.kokoro_engine as kokoro_mod
import engines.edge_engine as edge_mod

APP_VERSION = "1.0.0"

# 引擎注册表：新增引擎在这里挂一行即可
ENGINES: dict[str, Any] = {
    kokoro_mod.engine.name: kokoro_mod.engine,
    edge_mod.engine.name: edge_mod.engine,
}
DEFAULT_ENGINE = "kokoro"

app = FastAPI(title="导购陪练 · 本地 TTS", version=APP_VERSION)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)

# 同句缓存：陪练台词高度重复（开场白、追问、反驳）
_CACHE: dict[str, bytes] = {}
_CACHE_MAX = 128
_STATS = {"requests": 0, "cache_hits": 0, "synth_ms": []}


def _wav_bytes(audio: np.ndarray, sr: int) -> bytes:
    buf = io.BytesIO()
    sf.write(buf, audio, sr, format="WAV", subtype="PCM_16")
    return buf.getvalue()


def _pick(engine: str | None, voice: str | None) -> tuple[Any, str]:
    """解析引擎和音色；voice 未指定时取该引擎第一个。"""
    eng = ENGINES.get(engine or DEFAULT_ENGINE)
    if eng is None:
        raise HTTPException(400, f"未知引擎：{engine}")
    vs = eng.voices()
    if not vs:
        raise HTTPException(503, f"引擎 {eng.name} 无可用音色")
    if voice:
        ids = {v["id"] for v in vs}
        if voice not in ids:
            raise HTTPException(400, f"引擎 {eng.name} 不支持音色 {voice}")
        return eng, voice
    return eng, vs[0]["id"]


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "version": APP_VERSION,
        "default_engine": DEFAULT_ENGINE,
        "engines": {k: v.info() for k, v in ENGINES.items()},
        "stats": {
            "requests": _STATS["requests"],
            "cache_hits": _STATS["cache_hits"],
            "cache_size": len(_CACHE),
            "avg_synth_ms": round(
                sum(_STATS["synth_ms"]) / len(_STATS["synth_ms"]), 1
            ) if _STATS["synth_ms"] else None,
        },
    }


@app.get("/engines")
def engines() -> dict:
    return {"ok": True, "engines": [v.info() for v in ENGINES.values()]}


@app.get("/voices")
def voices(engine: str | None = Query(None), gender: str | None = Query(None)) -> dict:
    out = []
    for e in ENGINES.values():
        if engine and e.name != engine:
            continue
        out.extend(e.voices())
    if gender:
        out = [v for v in out if v.get("gender") == gender]
    return {"ok": True, "count": len(out), "voices": out}


@app.post("/tts")
async def tts(request: Request) -> Response:
    body: dict = await request.json()
    text = str(body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "缺少 text")

    eng, voice = _pick(body.get("engine"), body.get("voice"))
    try:
        speed = float(body.get("speed") or 1.0)
    except (TypeError, ValueError):
        speed = 1.0
    speed = max(0.5, min(1.6, speed))

    key = f"{eng.name}|{voice}|{speed}|{text}"
    _STATS["requests"] += 1
    if key in _CACHE:
        _STATS["cache_hits"] += 1
        data = _CACHE[key]
        return Response(data, media_type="audio/wav",
                        headers={"X-Cache": "hit", "X-Engine": eng.name, "X-Voice": voice})

    t0 = time.time()
    try:
        audio, sr = eng.synthesize(text, voice, speed)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(500, f"合成失败：{e}")
    ms = round((time.time() - t0) * 1000)
    _STATS["synth_ms"].append(ms)
    if len(_STATS["synth_ms"]) > 200:
        _STATS["synth_ms"] = _STATS["synth_ms"][-200:]

    data = _wav_bytes(audio, sr)
    if len(_CACHE) >= _CACHE_MAX:
        _CACHE.pop(next(iter(_CACHE)))
    _CACHE[key] = data

    dur = len(audio) / sr
    return Response(
        data, media_type="audio/wav",
        headers={
            "X-Cache": "miss",
            "X-Engine": eng.name,
            "X-Voice": voice,
            "X-Synth-Ms": str(ms),
            "X-Duration": f"{dur:.2f}",
            "X-RTF": f"{dur / max(ms / 1000, 1e-6):.1f}",  # 实时率，越高越快
        },
    )


@app.get("/speak")
def speak(
    text: str = Query(..., min_length=1),
    voice: str | None = None,
    engine: str | None = None,
    speed: float = 1.0,
) -> Response:
    eng, v = _pick(engine, voice)
    key = f"{eng.name}|{v}|{speed}|{text}"
    if key not in _CACHE:
        audio, sr = eng.synthesize(text, v, max(0.5, min(1.6, speed)))
        _CACHE[key] = _wav_bytes(audio, sr)
    return Response(_CACHE[key], media_type="audio/wav", headers={"X-Voice": v})


@app.post("/tts/stream")
async def tts_stream(request: Request) -> Response:
    """
    真流式：按句切分，逐段推 WAV 二进制帧。

    帧格式（每帧）：
        4 字节大端长度 N + N 字节 PCM(f32le, 24kHz, mono)

    这样首段 400ms 左右就能出声，而整句要 2.7s。
    前端边收边播，陪练的"开口延迟"体验差别很大。
    """
    body: dict = await request.json()
    text = str(body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "缺少 text")
    eng, voice = _pick(body.get("engine"), body.get("voice"))
    speed = max(0.5, min(1.6, float(body.get("speed") or 1.0)))

    from starlette.responses import StreamingResponse
    import struct

    def gen():
        try:
            for chunk in eng.stream(text, voice, speed):
                if chunk.size:
                    pcm = chunk.astype(np.float32).tobytes()
                    yield struct.pack(">I", len(pcm)) + pcm
        except Exception as e:
            # 已开始推流后无法改状态码，用空帧结束，让前端感知异常
            print(f"[stream] 中断：{e}")

    return StreamingResponse(
        gen(),
        media_type="application/octet-stream",
        headers={"X-Voice": voice, "X-Engine": eng.name, "X-Frame": "len+pcm_f32le_24k"},
    )


@app.post("/tts/split")
async def tts_split(request: Request) -> Response:
    """
    按句切分并逐段合成，返回 JSON（每段一个 base64 WAV）。

    适合小程序/uni-app：没有流式解码能力，但可以"先播第一段、边播边拿后面的"。
    比整句合成早 2 秒出声。
    """
    import base64

    body: dict = await request.json()
    text = str(body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "缺少 text")
    eng, voice = _pick(body.get("engine"), body.get("voice"))
    speed = max(0.5, min(1.6, float(body.get("speed") or 1.0)))

    # 引擎若无分段能力（如 edge），退化为单段
    segs_text = kokoro_mod.split_sentences(text) if hasattr(kokoro_mod, "split_sentences") else [text]
    frames = []
    for seg in segs_text:
        try:
            audio, sr = eng.synthesize(seg, voice, speed)
            frames.append({
                "text": seg,
                "wav": base64.b64encode(_wav_bytes(audio, sr)).decode(),
                "dur": round(len(audio) / sr, 2),
            })
        except Exception as e:
            frames.append({"text": seg, "error": str(e)})
    return JSONResponse({
        "ok": True,
        "engine": eng.name,
        "voice": voice,
        "segments": frames,
        "total": len(frames),
    })


@app.get("/", response_class=HTMLResponse)
def index() -> str:
    return (kokoro_mod.ROOT / "static" / "index.html").read_text(encoding="utf-8")


def _warmup() -> None:
    """启动后预热：加载模型 + 跑一句，避免首个真实请求等 9 秒。"""
    try:
        t0 = time.time()
        eng = ENGINES[DEFAULT_ENGINE]
        vs = eng.voices()
        if vs:
            eng.synthesize("预热", vs[0]["id"])
        print(f"[warmup] {DEFAULT_ENGINE} 预热完成，{round((time.time()-t0)*1000)}ms")
    except Exception as e:
        print(f"[warmup] 预热失败：{e}")


@app.on_event("startup")
def _on_startup() -> None:
    import threading
    threading.Thread(target=_warmup, daemon=True).start()


if __name__ == "__main__":
    import uvicorn
    print("=" * 62)
    print("  导购陪练 · 本地 TTS 服务")
    print("  试听台：http://127.0.0.1:9880/")
    print("  健康检查：http://127.0.0.1:9880/health")
    print("=" * 62)
    uvicorn.run(app, host="127.0.0.1", port=9880, log_level="info")