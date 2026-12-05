import { tts, ZH_VOICES } from '@/server/voice';
import { fail, preflight, readJson, json, CORS } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** GET → 可选音色列表 */
export async function GET() {
  return json({ ok: true, voices: ZH_VOICES });
}

/** POST { text, voice?, rate? } → audio/mpeg 二进制 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ text?: string; voice?: string; rate?: string }>(req);
    const buf = await tts(String(body.text || ''), { voice: body.voice, rate: body.rate });
    return new Response(new Uint8Array(buf), {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(buf.length),
        'Cache-Control': 'public, max-age=600',
        ...CORS,
      },
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
