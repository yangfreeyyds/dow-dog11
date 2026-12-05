import {
  loadLearnContent, getProgress, listAttempts, progressOf, attemptCount,
} from '@/server/learn';
import { drawQuestions, toPublicQuestion } from '@/server/examEngine';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/**
 * 开始考试：服务端抽题，只下发题面与选项（不含答案与解析）
 * 抽题用 attemptId 作随机种子，提交时服务端按同一种子复现同一套题，无需存中间态。
 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ paperId?: string; guideId?: string }>(req);
    const paperId = String(body.paperId || '').trim();
    const guideId = String(body.guideId || '待补充').trim();
    if (!paperId) return fail(400, 'paperId 必填');

    const [{ courses, questions, papers }, progress, attempts] = await Promise.all([
      loadLearnContent(), getProgress(), listAttempts(),
    ]);

    const paper = papers.find((p) => p.id === paperId);
    if (!paper) return fail(404, '试卷不存在');
    if (!paper.enabled) return fail(400, '该试卷已停用');

    const course = courses.find((c) => c.id === paper.courseId);
    if (course) {
      if (!course.enabled) return fail(400, '所属课程已停用');
      if (course.requireStudyBeforeExam) {
        const prog = progressOf(progress, guideId, course.id);
        const missing = course.chapters.filter((ch) => !prog.chapterIds.includes(ch.id));
        if (missing.length) {
          return fail(400, `还有 ${missing.length} 个章节未学完：${missing.map((m) => m.title).join('、')}`);
        }
      }
    }

    if (paper.maxAttempts > 0) {
      const used = attemptCount(attempts, guideId, paper.id);
      if (used >= paper.maxAttempts) return fail(400, `已达参考次数上限（${paper.maxAttempts} 次）`);
    }

    const attemptId = `EX-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const drawn = drawQuestions(paper, questions, attemptId);
    if (!drawn.length) return fail(400, '该试卷暂无可用题目（题目可能全部待门店补充或已停用）');

    return ok({
      attemptId,
      startedAt: new Date().toISOString(),
      paper: {
        id: paper.id,
        name: paper.name,
        desc: paper.desc,
        durationMinutes: paper.durationMinutes,
        passScore: paper.passScore,
      },
      course: course ? { id: course.id, name: course.name } : null,
      questions: drawn.map(toPublicQuestion),
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
