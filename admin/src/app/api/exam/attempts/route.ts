import { listAttempts, attemptsOf, removeAttempts } from '@/server/learn';
import { ok, fail, preflight, query } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 考试记录（后台看全店，导购端带 guideId 只看自己） */
export async function GET(req: Request) {
  try {
    const q = query(req);
    const all = await listAttempts();
    const rows = q.guideId ? attemptsOf(all, q.guideId) : all;
    return ok({ rows, total: rows.length });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

/** 清理考试记录：?id=xxx 删单条，?guideId=xxx 删该导购全部 */
export async function DELETE(req: Request) {
  try {
    const q = query(req);
    const id = String(q.id || '').trim();
    const guideId = String(q.guideId || '').trim();
    if (!id && !guideId) return fail(400, 'id 或 guideId 必填');
    const { removed, source } = await removeAttempts({ id: id || undefined, guideId: guideId || undefined });
    return ok({ removed, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
