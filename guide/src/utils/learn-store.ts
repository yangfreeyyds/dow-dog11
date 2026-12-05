/**
 * 教学 · 考试 共享状态（模块级 reactive，切页不丢）
 *
 * 课程、章节进度、考试记录全部来自服务端 /api/learn，
 * 因此导购在手机上学完的章节，后台与全店立即可见。
 */
import { reactive } from 'vue';
import { api } from './api';
import type { ApiRecord } from './api';
import { getProfile } from './storage';
import type { CourseLite, AttemptLite, ExamResult, ReviewItem } from './learn-types';

/** 某个场景的练习概况（来自共享成绩库，让「练」这一环在成绩页可见） */
export interface PracticeStat {
  sceneId: string;
  count: number;
  bestScore: number;
  lastScore: number;
  lastAt: string;
  passed: boolean;
}

export const learnState = reactive({
  courses: [] as CourseLite[],
  attempts: [] as AttemptLite[],
  /** 该导购的陪练记录，按场景聚合 */
  practice: [] as PracticeStat[],
  stats: { courses: 0, questions: 0, drawable: 0 },
  source: '',
  loading: false,
  loaded: false,
  error: '',
  /** 最近一次交卷结果，供成绩页展示 */
  lastResult: null as ExamResult | null,
  lastReview: [] as ReviewItem[],
  /** 从课程/成绩页跳回大厅时预选的陪练场景 */
  presetSceneId: '',
  /** 预选场景时是否直接进实时语音（考后补弱用） */
  presetVoice: false,
});

export function guideId(): string {
  const p = getProfile();
  return p.guideId || '待补充';
}

export function guideName(): string {
  return getProfile().guideName || '';
}

export function storeName(): string {
  return getProfile().storeName || '';
}

export async function loadLearn(force = false): Promise<void> {
  if (learnState.loading) return;
  if (learnState.loaded && !force) return;
  learnState.loading = true;
  learnState.error = '';
  try {
    const r = await api.learnBootstrap(guideId());
    learnState.courses = r.courses;
    learnState.attempts = r.attempts;
    learnState.stats = r.stats;
    learnState.source = r.source;
    learnState.loaded = true;
  } catch (e) {
    learnState.error = e instanceof Error ? e.message : String(e);
  } finally {
    learnState.loading = false;
  }
  // 陪练记录单独拉：失败不影响学习与考试主流程
  try {
    const rec = await api.listRecords({ guide: guideId(), limit: 200 });
    learnState.practice = aggregatePractice(rec.rows || []);
  } catch { /* 成绩库不可达时保持空列表 */ }
}

/** 把陪练成绩行按场景聚合成「练过几次 / 最高分 / 最近一次」 */
export function aggregatePractice(rows: ApiRecord[]): PracticeStat[] {
  const map = new Map<string, PracticeStat>();
  for (const r of rows) {
    const sid = String(r.scene_id || '').trim();
    if (!sid) continue;
    const score = Number(r.total_score) || 0;
    const at = String(r.created_at || '');
    const cur = map.get(sid);
    if (!cur) {
      map.set(sid, { sceneId: sid, count: 1, bestScore: score, lastScore: score, lastAt: at, passed: !!r.passed });
      continue;
    }
    cur.count += 1;
    cur.bestScore = Math.max(cur.bestScore, score);
    if (at >= cur.lastAt) { cur.lastScore = score; cur.lastAt = at; cur.passed = !!r.passed; }
  }
  return [...map.values()].sort((a, b) => (b.lastAt > a.lastAt ? 1 : -1));
}

/** 查某个场景的练习概况 */
export function practiceOf(sceneId: string): PracticeStat | undefined {
  return learnState.practice.find((p) => p.sceneId === sceneId);
}

/** 标记章节学完并就地更新进度，不整页重拉 */
export async function completeChapter(courseId: string, chapterId: string): Promise<void> {
  await api.markChapter({ guideId: guideId(), courseId, chapterId });
  const course = learnState.courses.find((c) => c.id === courseId);
  if (!course) return;
  const ch = course.chapters.find((x) => x.id === chapterId);
  if (ch && !ch.done) {
    ch.done = true;
    course.progress = { done: course.progress.done + 1, total: course.progress.total };
  }
}

export function findCourse(courseId: string): CourseLite | undefined {
  return learnState.courses.find((c) => c.id === courseId);
}
