/**
 * 文本会话：创建一场陪练会话（与实时语音共用同一套引擎与配置）。
 *
 * POST { personaId, sceneId, difficulty }
 * → { sessionId, firstLine, persona, scene, difficulty }
 *
 * 导购端在线时走这里，保证文本训练与语音训练口径完全一致；
 * 断网时导购端回退本地引擎。
 */
import { ok, fail, preflight, readJson } from '@/server/http';
import { createVoiceSession, firstLine } from '@/server/voice-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

interface StartBody {
  personaId?: string;
  sceneId?: string;
  difficulty?: number;
}

export async function POST(req: Request) {
  try {
    const body = await readJson<StartBody>(req);
    const session = await createVoiceSession(
      String(body.personaId || 'P01'),
      String(body.sceneId || 'S1'),
      Number(body.difficulty) || 3,
    );
    return ok({
      sessionId: session.id,
      firstLine: firstLine(session),
      difficulty: session.difficulty,
      persona: {
        id: session.persona.id, name: session.persona.name, identity: session.persona.identity,
        budget: session.persona.budget, need: session.persona.need,
        personality: session.persona.personality, emotion: session.persona.emotion,
        objection: session.persona.objection,
      },
      scene: { id: session.scene.id, name: session.scene.name, goal: session.scene.goal },
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
