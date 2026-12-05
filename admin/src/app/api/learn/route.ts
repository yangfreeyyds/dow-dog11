import {
  loadLearnContent, getProgress, listAttempts, progressOf, attemptsOf, attemptCount,
} from '@/server/learn';
import { isDrawable } from '@/server/examEngine';
import { ok, fail, preflight, query } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/**
 * 导购端一次拉齐：课程 + 试卷概要 + 学习进度 + 考试记录
 * 题目只给数量，不下发题面与答案（考试时才由 /api/exam/start 抽题）
 */
export async function GET(req: Request) {
  try {
    const q = query(req);
    const guideId = q.guideId || '';
    const [{ courses, questions, papers, source }, progress, attempts] = await Promise.all([
      loadLearnContent(), getProgress(), listAttempts(),
    ]);

    const drawableCount = questions.filter(isDrawable).length;

    const courseList = courses
      .filter((c) => c.enabled)
      .sort((a, b) => a.order - b.order)
      .map((c) => {
        const paper = papers.find((p) => p.id === c.paperId && p.enabled) || null;
        const prog = progressOf(progress, guideId, c.id);
        const doneCount = c.chapters.filter((ch) => prog.chapterIds.includes(ch.id)).length;
        const myAttempts = attemptsOf(attempts, guideId).filter((a) => a.courseId === c.id);
        const best = myAttempts.reduce((m, a) => Math.max(m, a.score), 0);
        return {
          id: c.id,
          name: c.name,
          goal: c.goal,
          order: c.order,
          requireStudyBeforeExam: c.requireStudyBeforeExam,
          sceneIds: c.sceneIds,
          chapters: c.chapters.map((ch) => ({
            id: ch.id,
            title: ch.title,
            content: ch.content,
            keyPoints: ch.keyPoints,
            questionCount: ch.questionIds.length,
            sceneIds: ch.sceneIds,
            pending: ch.pending,
            done: prog.chapterIds.includes(ch.id),
          })),
          progress: { done: doneCount, total: c.chapters.length },
          paper: paper ? {
            id: paper.id,
            name: paper.name,
            desc: paper.desc,
            durationMinutes: paper.durationMinutes,
            passScore: paper.passScore,
            maxAttempts: paper.maxAttempts,
            usedAttempts: attemptCount(attempts, guideId, paper.id),
          } : null,
          bestScore: myAttempts.length ? best : null,
          passed: myAttempts.some((a) => a.passed),
        };
      });

    return ok({
      courses: courseList,
      stats: { courses: courseList.length, questions: questions.length, drawable: drawableCount },
      attempts: attemptsOf(attempts, guideId).slice(0, 20).map((a) => ({
        id: a.id,
        paperId: a.paperId,
        paperName: a.paperName,
        courseId: a.courseId,
        score: a.score,
        passed: a.passed,
        weakDims: a.weakDims,
        recommendedScenes: a.recommendedScenes,
        submittedAt: a.submittedAt,
      })),
      source,
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
