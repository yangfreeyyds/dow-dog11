/**
 * 签发 LiveKit 房间令牌并创建实时语音会话。
 *
 * POST { personaId, sceneId, difficulty, guideName, storeName }
 * → { token, url, room, sessionId, firstLine, persona, scene, difficulty }
 *
 * 密钥只在服务端；前端拿到的只是短期 JWT。
 */
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { ok, fail, preflight, readJson } from '@/server/http';
import { createVoiceSession, firstLine } from '@/server/voice-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

interface TokenBody {
  personaId?: string;
  sceneId?: string;
  difficulty?: number;
  guideName?: string;
  storeName?: string;
  guideId?: string;
  storeId?: string;
}

export async function POST(req: Request) {
  try {
    const url = process.env.LIVEKIT_URL;
    const key = process.env.LIVEKIT_API_KEY;
    const secret = process.env.LIVEKIT_API_SECRET;
    if (!url || !key || !secret) {
      return fail(500, '服务端未配置 LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET');
    }

    const body = await readJson<TokenBody>(req);
    const session = await createVoiceSession(
      String(body.personaId || 'P01'),
      String(body.sceneId || 'S1'),
      Number(body.difficulty) || 3,
    );
    const room = `train-${session.id}`;
    const line = firstLine(session);

    const metadata = JSON.stringify({
      sessionId: session.id,
      personaId: session.persona.id,
      sceneId: session.scene.id,
      difficulty: session.difficulty,
      persona: {
        id: session.persona.id, name: session.persona.name, identity: session.persona.identity,
        budget: session.persona.budget, need: session.persona.need,
        personality: session.persona.personality, emotion: session.persona.emotion,
        objection: session.persona.objection,
      },
      scene: { id: session.scene.id, name: session.scene.name, goal: session.scene.goal },
      firstLine: line,
    });

    // 房间 metadata 让 agent 一进房就能拿到人设/场景/会话 ID
    const svc = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret);
    await svc.createRoom({ name: room, metadata, emptyTimeout: 10 * 60, maxParticipants: 2 });

    const identity = `guide-${String(body.guideId || body.guideName || 'anon')}`;
    const at = new AccessToken(key, secret, {
      identity,
      name: String(body.guideName || '导购'),
      metadata: JSON.stringify({ sessionId: session.id, role: 'guide' }),
      ttl: '2h',
    });
    at.addGrant({ roomJoin: true, room, canPublish: true, canSubscribe: true });
    const token = await at.toJwt();

    return ok({
      token,
      url,
      room,
      sessionId: session.id,
      firstLine: line,
      difficulty: session.difficulty,
      persona: { id: session.persona.id, name: session.persona.name },
      scene: { id: session.scene.id, name: session.scene.name },
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
