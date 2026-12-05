import { ragAsk } from '@/server/rag';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 检索 + 生成：基于知识库回答，带引用来源 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ query?: string; mode?: string; topK?: number }>(req);
    const q = String(body.query || '').trim();
    if (!q) return fail(400, '请输入要问的问题');
    const r = await ragAsk(q, body.mode || 'hybrid', Number(body.topK) || 8);
    return ok({ query: q, mode: body.mode || 'hybrid', ms: r.ms, answer: r.answer });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
