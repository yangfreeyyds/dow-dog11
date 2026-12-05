import { getProgress, markChapterDone, progressOf, removeProgress } from '@/server/learn';
import { ok, fail, preflight, query, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 学习进度：guideId → courseId → 已学章节 */
export async function GET(req: Request) {
  try {
    const q = query(req);
    const guideId = q.guideId || '';
    const all = await getProgress();
    return ok({ progress: guideId ? (all[guideId] || {}) : all, source: 'cloud' });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

/** 标记某章节学完（幂等），立即写云端，全店可见 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ guideId?: string; courseId?: string; chapterId?: string }>(req);
    const guideId = String(body.guideId || '').trim();
    const courseId = String(body.courseId || '').trim();
    const chapterId = String(body.chapterId || '').trim();
    if (!guideId || !courseId || !chapterId) return fail(400, 'guideId / courseId / chapterId 必填');

    const { progress, source } = await markChapterDone(guideId, courseId, chapterId);
    const all = await getProgress();
    return ok({ progress, course: progressOf(all, guideId, courseId), source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

/** 清理某个导购的学习进度（测试数据或离职导购）：?guideId=xxx */
export async function DELETE(req: Request) {
  try {
    const q = query(req);
    const guideId = String(q.guideId || '').trim();
    if (!guideId) return fail(400, 'guideId 必填');
    const { removed, source } = await removeProgress(guideId);
    return ok({ removed, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
