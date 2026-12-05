import { ragSearch } from '@/server/rag';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 纯检索（不调用生成模型）：返回实体 / 关系 / 原文片段，可溯源到知识表 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ query?: string; mode?: string; topK?: number }>(req);
    const q = String(body.query || '').trim();
    if (!q) return fail(400, '请输入要检索的问题');
    const r = await ragSearch(q, body.mode || 'hybrid', Number(body.topK) || 8);
    return ok({ query: q, mode: body.mode || 'hybrid', ms: r.ms, data: r.data });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
