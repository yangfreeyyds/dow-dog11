import { asr } from '@/server/voice';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** POST { audio: base64 或 data URL, mime } → { text } */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ audio?: string; mime?: string }>(req);
    const audio = String(body.audio || '');
    if (!audio) return fail(400, '缺少音频数据');
    if (audio.length > 12 * 1024 * 1024) return fail(413, '音频过大（上限约 9MB 原始数据）');
    const r = await asr(audio, body.mime || 'audio/wav');
    if (!r.text) return ok({ text: '', model: r.model, ms: r.ms, empty: true });
    return ok({ text: r.text, model: r.model, ms: r.ms });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
