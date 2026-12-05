import { tts, ZH_VOICES, localTtsHealth } from '@/server/voice';
import { fail, preflight, readJson, json, CORS } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** GET → 可选音色列表 + 本地服务状态 */
export async function GET() {
  const local = await localTtsHealth();
  return json({ ok: true, voices: ZH_VOICES, localTts: local });
}

/** POST { text, voice?, rate?, speed? } → 音频二进制（本地 WAV / 云端 MP3） */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ text?: string; voice?: string; rate?: string; speed?: number }>(req);
    const { buffer, mime, engine } = await tts(String(body.text || ''), {
      voice: body.voice,
      rate: body.rate,
      speed: body.speed,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'public, max-age=600',
        'X-TTS-Engine': engine,
        ...CORS,
      },
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}