/**
 * 教学 · 考试 服务层（服务端）
 *
 * 存储沿用现有 knowledge_rows（零 DDL，与陪练配置同一套「云端优先 + 本地兜底」）：
 *   cfg_courses    课程数组
 *   cfg_questions  题库数组
 *   cfg_papers     试卷数组
 *   learn_progress 导购学习进度（guideId → courseId → 已学章节）
 *   exam_attempts  考试记录（保留最近 500 条）
 */
import { readConfig, writeConfig } from './repo';
import {
  normalizeCourseList, normalizeQuestionList, normalizePaperList,
} from '@/config/learn-defaults';
import type {
  Course, Question, ExamPaper, ExamAttempt, LearnProgress, CourseProgress,
} from '@/types/learn';

export const CFG_COURSES = 'cfg_courses';
export const CFG_QUESTIONS = 'cfg_questions';
export const CFG_PAPERS = 'cfg_papers';
export const LEARN_PROGRESS = 'learn_progress';
export const EXAM_ATTEMPTS = 'exam_attempts';

const MAX_ATTEMPTS = 500;

export type Source = 'cloud' | 'file' | 'default';

export async function getCourses(): Promise<{ courses: Course[]; source: Source }> {
  try {
    const { value, source } = await readConfig<unknown>(CFG_COURSES);
    if (value != null) return { courses: normalizeCourseList(value), source };
  } catch { /* 落到默认值 */ }
  return { courses: normalizeCourseList(null), source: 'default' };
}

export async function saveCourses(input: unknown): Promise<{ courses: Course[]; source: Source }> {
  const courses = normalizeCourseList(input);
  const { source } = await writeConfig(CFG_COURSES, courses);
  return { courses, source };
}

export async function getQuestions(): Promise<{ questions: Question[]; source: Source }> {
  try {
    const { value, source } = await readConfig<unknown>(CFG_QUESTIONS);
    if (value != null) return { questions: normalizeQuestionList(value), source };
  } catch { /* 落到默认值 */ }
  return { questions: normalizeQuestionList(null), source: 'default' };
}

export async function saveQuestions(input: unknown): Promise<{ questions: Question[]; source: Source }> {
  const questions = normalizeQuestionList(input);
  const { source } = await writeConfig(CFG_QUESTIONS, questions);
  return { questions, source };
}

export async function getPapers(): Promise<{ papers: ExamPaper[]; source: Source }> {
  try {
    const { value, source } = await readConfig<unknown>(CFG_PAPERS);
    if (value != null) return { papers: normalizePaperList(value), source };
  } catch { /* 落到默认值 */ }
  return { papers: normalizePaperList(null), source: 'default' };
}

export async function savePapers(input: unknown): Promise<{ papers: ExamPaper[]; source: Source }> {
  const papers = normalizePaperList(input);
  const { source } = await writeConfig(CFG_PAPERS, papers);
  return { papers, source };
}

/** 一次拿到全部教学内容，供后台配置页与导购端大厅使用 */
export async function loadLearnContent(): Promise<{
  courses: Course[]; questions: Question[]; papers: ExamPaper[]; source: Source;
}> {
  const [c, q, p] = await Promise.all([getCourses(), getQuestions(), getPapers()]);
  return {
    courses: c.courses,
    questions: q.questions,
    papers: p.papers,
    source: c.source === 'cloud' || q.source === 'cloud' || p.source === 'cloud' ? 'cloud' : c.source,
  };
}

/* ------------------------------ 学习进度 ------------------------------ */

export async function getProgress(): Promise<LearnProgress> {
  try {
    const { value } = await readConfig<unknown>(LEARN_PROGRESS);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as LearnProgress;
    }
  } catch { /* 落到空进度 */ }
  return {};
}

export function progressOf(all: LearnProgress, guideId: string, courseId: string): CourseProgress {
  const g = all[guideId] || {};
  return g[courseId] || { chapterIds: [], updatedAt: '' };
}

/** 标记章节学完（幂等）；返回该课程最新进度 */
export async function markChapterDone(
  guideId: string, courseId: string, chapterId: string,
): Promise<{ progress: CourseProgress; source: Source }> {
  const all = await getProgress();
  const g = all[guideId] || (all[guideId] = {});
  const cur = g[courseId] || (g[courseId] = { chapterIds: [], updatedAt: '' });
  if (!cur.chapterIds.includes(chapterId)) cur.chapterIds.push(chapterId);
  cur.updatedAt = new Date().toISOString();
  const { source } = await writeConfig(LEARN_PROGRESS, all);
  return { progress: cur, source };
}

/* ------------------------------ 考试记录 ------------------------------ */

export async function listAttempts(): Promise<ExamAttempt[]> {
  try {
    const { value } = await readConfig<unknown>(EXAM_ATTEMPTS);
    if (Array.isArray(value)) return value as ExamAttempt[];
  } catch { /* 落到空 */ }
  return [];
}

export async function addAttempt(attempt: ExamAttempt): Promise<{ source: Source }> {
  const all = await listAttempts();
  const next = [attempt, ...all.filter((a) => a.id !== attempt.id)].slice(0, MAX_ATTEMPTS);
  const { source } = await writeConfig(EXAM_ATTEMPTS, next);
  return { source };
}

export function attemptsOf(all: ExamAttempt[], guideId: string): ExamAttempt[] {
  if (!guideId) return all;
  return all.filter((a) => a.guideId === guideId);
}

/**
 * 清理考试记录：按 id 删单条，或按 guideId 删某个导购的全部记录。
 * 用于后台清除测试数据；返回删除条数。
 */
export async function removeAttempts(
  filter: { id?: string; guideId?: string },
): Promise<{ removed: number; source: Source }> {
  const all = await listAttempts();
  const next = all.filter((a) => {
    if (filter.id) return a.id !== filter.id;
    if (filter.guideId) return a.guideId !== filter.guideId;
    return true;
  });
  const { source } = await writeConfig(EXAM_ATTEMPTS, next);
  return { removed: all.length - next.length, source };
}

/** 清理某个导购的学习进度（测试数据或离职导购） */
export async function removeProgress(
  guideId: string,
): Promise<{ removed: boolean; source: Source }> {
  const all = await getProgress();
  if (!(guideId in all)) return { removed: false, source: 'cloud' };
  delete all[guideId];
  const { source } = await writeConfig(LEARN_PROGRESS, all);
  return { removed: true, source };
}

/** 该导购在该试卷上已考次数 */
export function attemptCount(all: ExamAttempt[], guideId: string, paperId: string): number {
  return all.filter((a) => a.guideId === guideId && a.paperId === paperId).length;
}
