/**
 * 实时语音对话：一轮台词。
 *
 * POST { sessionId, guideText, personaId?, sceneId?, difficulty?, history? }
 * → { sessionId, reply, directive, kind, source, turn }
 *
 * sessionId 失效（agent 重启 / 服务重启）时，用 personaId + sceneId 重建会话，
 * 保证语音对话不会因为内存会话丢失而中断。
 */
import { ok, fail, preflight, readJson } from '@/server/http';
import {
  createVoiceSession, getVoiceSession, voiceTurn,
} from '@/server/voice-session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

interface TurnBody {
  sessionId?: string;
  guideText?: string;
  personaId?: string;
  sceneId?: string;
  difficulty?: number;
}

export async function POST(req: Request) {
  try {
    const body = await readJson<TurnBody>(req);
    const text = String(body.guideText || '').trim();
    if (!text) return fail(400, '缺少导购说的话');

    let session = body.sessionId ? getVoiceSession(body.sessionId) : undefined;
    if (!session) {
      session = await createVoiceSession(
        String(body.personaId || 'P01'),
        String(body.sceneId || 'S1'),
        Number(body.difficulty) || 3,
      );
    }

    const r = await voiceTurn(session, text);
    return ok({ ...r });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
