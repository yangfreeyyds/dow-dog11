"""
导购陪练 · 实时语音对话 Agent（基于 LiveKit Agents 改造）

分工：
  * 本 agent：VAD 断句 → 雅迪网关 ASR → 把导购说的话交给后端 → 本地 TTS 播报 → 支持插话打断
  * Next 后端（/api/voice/*）：确定性规则引擎出「顾客脚本台词」+ LLM 口吻改写 + 校验回退，
    评分与红线判定仍在后端 —— 教学口径不依赖大模型。

会话配置通过房间 metadata 传入（JSON）：
  { "sessionId", "persona": {...}, "scene": {...}, "difficulty": 3, "firstLine": "..." }
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path

import aiohttp
from dotenv import load_dotenv
from livekit.agents import (
    Agent,
    AgentServer,
    AgentSession,
    AutoSubscribe,
    JobContext,
    cli,
)
from livekit.agents.stt import StreamAdapter
from livekit.plugins import silero

from agent.tts_provider import create_tts
from agent.yadea_stt import YadeaSTT

# 本地 TTS 模型的路径含中文时 kaldifst 读不了，模型用相对路径，这里固定工作目录为 voice/
os.chdir(Path(__file__).resolve().parent.parent)

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

logger = logging.getLogger("voice.agent")
BACKEND = (os.environ.get("BACKEND_BASE") or "http://127.0.0.1:8788").rstrip("/")

server = AgentServer()


class CustomerAgent(Agent):
    """顾客角色。本 agent 不让 LLM 自由发挥，台词一律来自后端规则引擎。"""

    def __init__(self, cfg: dict) -> None:
        self.cfg = cfg
        super().__init__(instructions="（台词由后端规则引擎下发，此处不使用 LLM）")


def _room_config(ctx: JobContext) -> dict:
    raw = ctx.room.metadata or ""
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("房间 metadata 不是合法 JSON：%s", raw[:200])
        return {}


@server.rtc_session()
async def entrypoint(ctx: JobContext) -> None:
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    cfg = _room_config(ctx)
    logger.info("房间 %s 配置：%s", ctx.room.name, json.dumps(cfg, ensure_ascii=False)[:400])

    vad = silero.VAD.load(
        min_speech_duration=0.15,
        min_silence_duration=0.55,
        prefix_padding_duration=0.3,
    )
    session = AgentSession(
        stt=StreamAdapter(stt=YadeaSTT(), vad=vad),
        vad=vad,
        tts=create_tts(),
        allow_interruptions=True,
        min_interruption_duration=0.5,
    )

    agent = CustomerAgent(cfg)
    await session.start(agent=agent, room=ctx.room)

    http = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15))
    history: list[dict] = []
    session_id = cfg.get("sessionId") or ""

    async def push_chat(role: str, text: str) -> None:
        """把对话文本通过 data channel 推给导购端，聊天区实时显示。"""
        try:
            await ctx.room.local_participant.publish_data(
                json.dumps({"type": role, "text": text}, ensure_ascii=False).encode("utf-8"),
                reliable=True,
                topic="chat",
            )
        except Exception as exc:  # noqa: BLE001 - 文本同步失败不影响语音
            logger.debug("推送对话文本失败：%s", exc)

    async def backend_turn(guide_text: str) -> str:
        """向后端要本轮顾客台词；后端不可达时用兜底话术，保证对话不中断。"""
        nonlocal session_id
        try:
            async with http.post(
                f"{BACKEND}/api/voice/turn",
                json={
                    "sessionId": session_id,
                    "guideText": guide_text,
                    "persona": cfg.get("persona"),
                    "scene": cfg.get("scene"),
                    "difficulty": cfg.get("difficulty", 3),
                    "history": history[-6:],
                },
            ) as resp:
                data = await resp.json()
                if resp.status == 200 and data.get("reply"):
                    session_id = data.get("sessionId") or session_id
                    return str(data["reply"])
                logger.warning("后端未给出台词：%s %s", resp.status, str(data)[:200])
        except Exception as exc:  # noqa: BLE001
            logger.warning("后端不可达：%s", exc)
        return "这个我还真不清楚，你接着说。"

    @session.on("user_input_transcribed")
    def on_user_input(ev) -> None:  # noqa: ANN001 - 必须是同步回调，异步用 create_task
        if not getattr(ev, "is_final", False):
            return
        text = (ev.transcript or "").strip()
        if not text:
            return
        logger.info("导购说：%s", text)
        asyncio.create_task(_reply_to(text))

    async def _reply_to(text: str) -> None:
        history.append({"role": "guide", "text": text})
        await push_chat("guide", text)
        reply = await backend_turn(text)
        history.append({"role": "customer", "text": reply})
        logger.info("顾客回：%s", reply)
        await push_chat("customer", reply)
        await session.say(reply)

    # 开场白
    first = cfg.get("firstLine") or "随便看看，我就转转。"
    history.append({"role": "customer", "text": first})
    await push_chat("customer", first)
    await session.say(first)

    ctx.add_shutdown_callback(lambda: http.close())


if __name__ == "__main__":
    cli.run_app(server)
