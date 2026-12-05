import { ragReview } from '@/server/rag';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function POST(req: Request) {
  try {
    const body = await readJson<{ ids?: string[]; action?: string }>(req);
    const ids = (body.ids || []).filter(Boolean);
    const action = body.action || '';
    if (!ids.length) return fail(400, '没有选中任何问答对');
    if (!['approve', 'reject', 'delete'].includes(action)) return fail(400, 'action 需为 approve / reject / delete');
    const r = await ragReview(ids, action as 'approve' | 'reject' | 'delete');
    return ok({ changed: r.changed, total: r.total });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
