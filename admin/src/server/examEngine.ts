/**
 * 题库判分与抽题引擎（服务端）
 *
 * 判分口径借鉴开源项目 billstark001/quizzy（MIT）：
 *   · 单选 / 判断：选项完全命中才得分；
 *   · 多选：全对满分，漏选但无错选得一半，有错选 0 分；
 *   · 填空：逐空比对，支持正则多写法（如「载人|带人|后座」）；
 *   · 简答：按参考关键词命中比例给分。
 * 改造点：增加「能力维度」聚合，薄弱维度直接驱动陪练场景推荐，形成学→考→练闭环。
 */
import type {
  Question, ExamPaper, DimScore, PublicQuestion, ChoiceOption,
} from '@/types/learn';
import { DIM_KEYS } from '@/types/config';

/* ------------------------------ 对外脱敏 ------------------------------ */

/** 下发给导购端的题目：剥离正确答案、参考答案与解析，防作弊 */
export function toPublicQuestion(q: Question): PublicQuestion {
  const base = {
    id: q.id,
    type: q.type,
    content: q.content,
    dim: q.dim,
    chapterId: q.chapterId,
    tags: q.tags,
    pending: q.pending,
    enabled: q.enabled,
    multiple: q.multiple,
  };
  if (q.type === 'choice' || q.type === 'judge') {
    return { ...base, options: (q.options || []).map((o) => ({ id: o.id, content: o.content })) };
  }
  if (q.type === 'blank') {
    return { ...base, blanks: (q.blanks || []).map((b) => ({ key: b.key })) };
  }
  return base;
}

/* ------------------------------ 抽题 ------------------------------ */

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 可抽题的池：启用、且内容不含待门店补充占位 */
export function isDrawable(q: Question): boolean {
  return q.enabled && !q.pending;
}

export function drawQuestions(paper: ExamPaper, all: Question[], seed: string): Question[] {
  const byId = new Map(all.map((q) => [q.id, q]));
  const strategy = paper.strategy;

  if (strategy.type === 'fixed') {
    return strategy.questionIds
      .map((id) => byId.get(id))
      .filter((q): q is Question => !!q && isDrawable(q));
  }

  const pool = all.filter((q) => {
    if (!isDrawable(q)) return false;
    if (strategy.dims.length && !strategy.dims.includes(q.dim)) return false;
    if (strategy.chapterIds.length && (!q.chapterId || !strategy.chapterIds.includes(q.chapterId))) return false;
    if (strategy.tags.length && !q.tags.some((t) => strategy.tags.includes(t))) return false;
    return true;
  });

  const rand = mulberry32(hashSeed(`${paper.id}:${seed}`));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.max(1, strategy.count));
}

/* ------------------------------ 判分 ------------------------------ */

function normalizeText(s: unknown): string {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。、；：！？,.;:!?（）()【】\[\]「」"'']/g, '');
}

function pickedIds(answer: unknown): string[] {
  if (Array.isArray(answer)) return answer.map((x) => String(x ?? '').trim()).filter(Boolean);
  if (answer === null || answer === undefined || answer === '') return [];
  return [String(answer).trim()];
}

function correctIds(options: ChoiceOption[] = []): string[] {
  return options.filter((o) => o.correct).map((o) => o.id);
}

function gradeChoice(q: Question, answer: unknown): number {
  const right = correctIds(q.options);
  const picked = pickedIds(answer);
  if (!right.length || !picked.length) return 0;
  if (!q.multiple) return picked.length === 1 && right.includes(picked[0]) ? 1 : 0;
  const hasWrong = picked.some((id) => !right.includes(id));
  if (hasWrong) return 0;
  const hit = picked.filter((id) => right.includes(id)).length;
  if (hit === right.length) return 1;
  return hit > 0 ? 0.5 : 0;
}

function gradeBlank(q: Question, answer: unknown): number {
  const blanks = q.blanks || [];
  if (!blanks.length) return 0;
  const map = (answer && typeof answer === 'object' && !Array.isArray(answer))
    ? (answer as Record<string, unknown>) : {};
  let ok = 0;
  blanks.forEach((b) => {
    const raw = String(map[b.key] ?? '').trim();
    if (!raw) return;
    if (b.regex) {
      try {
        if (new RegExp(b.answer, 'i').test(raw)) ok += 1;
      } catch { /* 正则配错时退回字面比对 */
        if (normalizeText(raw) === normalizeText(b.answer)) ok += 1;
      }
    } else if (normalizeText(raw) === normalizeText(b.answer)) {
      ok += 1;
    }
  });
  return ok / blanks.length;
}

function gradeText(q: Question, answer: unknown): number {
  const raw = String(answer ?? '').trim();
  if (!raw) return 0;
  const kws = q.keywords || [];
  if (!kws.length) return raw.length >= 10 ? 1 : 0;
  const norm = normalizeText(raw);
  const hit = kws.filter((k) => norm.includes(normalizeText(k))).length;
  return hit / kws.length;
}

/** 单题得分率 0–1 */
export function gradeQuestion(q: Question, answer: unknown): number {
  switch (q.type) {
    case 'choice':
    case 'judge': return gradeChoice(q, answer);
    case 'blank': return gradeBlank(q, answer);
    case 'text': return gradeText(q, answer);
    default: return 0;
  }
}

export interface GradeResult {
  /** 百分制总分 */
  score: number;
  dimScores: Record<string, DimScore>;
  wrongIds: string[];
  weakDims: string[];
  /** 每题得分率，供成绩页展示 */
  perQuestion: { id: string; rate: number; weight: number }[];
}

/** 整卷判分：按题目权重加权，聚合到五个能力维度 */
export function gradePaper(
  paper: ExamPaper,
  questions: Question[],
  answers: Record<string, unknown>,
): GradeResult {
  const dimScores: Record<string, DimScore> = DIM_KEYS.reduce((acc: Record<string, DimScore>, k) => {
    acc[k] = { got: 0, max: 0, rate: 0 };
    return acc;
  }, {});

  let got = 0;
  let max = 0;
  const wrongIds: string[] = [];
  const perQuestion: GradeResult['perQuestion'] = [];

  questions.forEach((q) => {
    const weight = paper.weights[q.id] > 0 ? paper.weights[q.id] : 1;
    const rate = gradeQuestion(q, answers[q.id]);
    got += weight * rate;
    max += weight;
    perQuestion.push({ id: q.id, rate, weight });
    if (rate < 1) wrongIds.push(q.id);

    const dim = dimScores[q.dim];
    if (dim) { dim.got += weight * rate; dim.max += weight; }
  });

  Object.values(dimScores).forEach((d) => {
    d.rate = d.max > 0 ? d.got / d.max : 0;
  });

  const score = max > 0 ? Math.round((got / max) * 100) : 0;
  const weakDims = DIM_KEYS.filter((k) => dimScores[k].max > 0 && dimScores[k].rate < 0.6);

  return { score, dimScores, wrongIds, weakDims, perQuestion };
}

/**
 * 薄弱维度 → 推荐陪练场景 ID
 * sceneByDim 的值可能是「S3 车型FAB介绍 + S4 续航电池」这种带名称的串，这里抽出 S 编号。
 */
export function scenesForDims(
  weakDims: string[],
  sceneByDim: Record<string, string>,
): string[] {
  const out: string[] = [];
  weakDims.forEach((dim) => {
    const raw = sceneByDim[dim];
    if (!raw) return;
    const ids = raw.match(/S\d+/g) || [];
    ids.forEach((id) => { if (!out.includes(id)) out.push(id); });
  });
  return out;
}
