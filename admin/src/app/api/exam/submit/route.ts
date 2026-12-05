import { loadLearnContent, addAttempt } from '@/server/learn';
import { drawQuestions, gradePaper, scenesForDims } from '@/server/examEngine';
import { getGlobalRules } from '@/server/config';
import { ok, fail, preflight, readJson } from '@/server/http';
import type { ExamAttempt } from '@/types/learn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/**
 * 交卷：服务端按 attemptId 复现同一套题 → 判分 → 写入共享成绩库
 * 返回总分、维度得分、错题、薄弱维度与推荐陪练场景，形成「考 → 练」闭环。
 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{
      attemptId?: string; paperId?: string; answers?: Record<string, unknown>;
      guideId?: string; guideName?: string; storeName?: string; startedAt?: string;
    }>(req);
    const attemptId = String(body.attemptId || '').trim();
    const paperId = String(body.paperId || '').trim();
    if (!attemptId || !paperId) return fail(400, 'attemptId / paperId 必填');

    const [{ courses, questions, papers }, { rules }] = await Promise.all([
      loadLearnContent(), getGlobalRules(),
    ]);

    const paper = papers.find((p) => p.id === paperId);
    if (!paper) return fail(404, '试卷不存在');

    const drawn = drawQuestions(paper, questions, attemptId);
    if (!drawn.length) return fail(400, '该试卷暂无可用题目');

    const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
    const graded = gradePaper(paper, drawn, answers);
    const passed = graded.score >= paper.passScore;

    const course = courses.find((c) => c.id === paper.courseId);
    const sceneByDim = Object.keys(paper.sceneByDim).length ? paper.sceneByDim : rules.sceneByDim;
    let recommendedScenes = scenesForDims(graded.weakDims, sceneByDim);
    // 全对通关时不再推荐补弱，改为推荐课程绑定的进阶场景
    if (!recommendedScenes.length && course) recommendedScenes = course.sceneIds.slice(0, 3);

    const submittedAt = new Date().toISOString();
    const startedAt = body.startedAt || submittedAt;
    const durationSec = Math.max(0, Math.round((Date.parse(submittedAt) - Date.parse(startedAt)) / 1000) || 0);

    const attempt: ExamAttempt = {
      id: attemptId,
      paperId: paper.id,
      paperName: paper.name,
      courseId: paper.courseId,
      guideId: String(body.guideId || '待补充'),
      guideName: String(body.guideName || ''),
      storeName: String(body.storeName || ''),
      questionIds: drawn.map((q) => q.id),
      answers,
      score: graded.score,
      passed,
      dimScores: graded.dimScores,
      wrongIds: graded.wrongIds,
      weakDims: graded.weakDims,
      recommendedScenes,
      startedAt,
      submittedAt,
      durationSec,
      dataStatus: '示例',
    };

    const { source } = await addAttempt(attempt);

    return ok({
      attempt,
      /** 交卷后才揭晓答案与解析 */
      review: drawn.map((q) => ({
        id: q.id,
        type: q.type,
        content: q.content,
        dim: q.dim,
        multiple: q.multiple,
        options: q.options,
        blanks: q.blanks,
        answerText: q.answerText,
        keywords: q.keywords,
        solution: q.solution,
        rate: graded.perQuestion.find((p) => p.id === q.id)?.rate ?? 0,
      })),
      source,
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
