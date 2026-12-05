/**
 * 教学 · 考试 · 陪练 一体化模型
 *
 * 三者靠「能力维度 DimKey」串成一条闭环：
 *   课程章节（学）→ 试卷题目（考）→ 薄弱维度反查陪练场景（练）
 *
 * 题目模型借鉴开源项目 billstark001/quizzy（MIT）的 question / quiz-paper 设计：
 * 单选、多选、填空（支持正则）、简答四种题型，试卷带权重、时长与抽题策略。
 * 改造点：去掉它的 IndexedDB 本地存储与版本哈希，改成读写我们的共享云数据库；
 * 额外增加「能力维度」和「所属章节」，使考试结果能直接驱动陪练推荐。
 *
 * 内容口径：车型、价格、续航、质保、上牌等门店未知信息一律标 pending，
 * 题目考的是「遇到不确定信息该怎么答」，而不是替门店编参数。
 */
import type { DimKey } from './config';

export type QuestionType = 'choice' | 'judge' | 'blank' | 'text';

/** 选择题选项 */
export interface ChoiceOption {
  id: string;
  content: string;
  correct: boolean;
}

/** 填空题的一个空 */
export interface BlankItem {
  key: string;
  answer: string;
  /** 答案按正则匹配（用于「3000|三千」这类多写法） */
  regex?: boolean;
}

export interface Question {
  id: string;
  type: QuestionType;
  /** 题干 */
  content: string;
  /** 选择题选项 */
  options?: ChoiceOption[];
  /** 多选 */
  multiple?: boolean;
  /** 填空题的空 */
  blanks?: BlankItem[];
  /** 简答题参考答案（展示用） */
  answerText?: string;
  /** 简答题自动判分关键词：命中比例即得分比例 */
  keywords?: string[];
  /** 解析（答完展示） */
  solution?: string;
  /** 考察的能力维度，与陪练五维一致 */
  dim: DimKey;
  /** 所属课程章节 ID */
  chapterId?: string;
  tags: string[];
  /** 内容待门店补充（车型/价格/续航等未知信息） */
  pending: boolean;
  enabled: boolean;
}

/** 课程章节：教学层 */
export interface Chapter {
  id: string;
  title: string;
  /** 学习正文 */
  content: string;
  /** 要点 */
  keyPoints: string[];
  /** 学完本章可自测的题目 */
  questionIds: string[];
  /** 学完本章推荐去练的陪练场景 */
  sceneIds: string[];
  /** 正文含待门店补充内容 */
  pending: boolean;
}

export interface Course {
  id: string;
  name: string;
  enabled: boolean;
  order: number;
  goal: string;
  chapters: Chapter[];
  /** 结课试卷 ID；空表示本课程不考试 */
  paperId: string;
  /** 通关后推荐去练的陪练场景 */
  sceneIds: string[];
  /** 必须学完全部章节才能参加考试 */
  requireStudyBeforeExam: boolean;
  updatedAt?: string;
}

/** 抽题策略 */
export type DrawStrategy =
  | { type: 'fixed'; questionIds: string[] }
  | {
      type: 'random';
      count: number;
      /** 限定维度；空数组表示不限 */
      dims: DimKey[];
      /** 限定标签；空数组表示不限 */
      tags: string[];
      /** 限定章节；空数组表示不限 */
      chapterIds: string[];
    };

export interface ExamPaper {
  id: string;
  name: string;
  enabled: boolean;
  courseId: string;
  desc: string;
  strategy: DrawStrategy;
  /** 限时（分钟）；0 表示不限时 */
  durationMinutes: number;
  /** 及格线（百分制） */
  passScore: number;
  /** 题目分值权重；未列出的按 1 计 */
  weights: Record<string, number>;
  /** 允许参考次数；0 表示不限 */
  maxAttempts: number;
  /** 薄弱维度 → 推荐陪练场景；留空则回退到全局规则的 sceneByDim */
  sceneByDim: Record<string, string>;
  updatedAt?: string;
}

export interface DimScore {
  got: number;
  max: number;
  /** 0–1 */
  rate: number;
}

/** 一次考试记录 */
export interface ExamAttempt {
  id: string;
  paperId: string;
  paperName: string;
  courseId: string;
  guideId: string;
  guideName: string;
  storeName: string;
  questionIds: string[];
  answers: Record<string, unknown>;
  /** 百分制总分 */
  score: number;
  passed: boolean;
  dimScores: Record<string, DimScore>;
  wrongIds: string[];
  weakDims: string[];
  recommendedScenes: string[];
  startedAt: string;
  submittedAt: string;
  durationSec: number;
  dataStatus: string;
}

/** 单个课程的学习进度 */
export interface CourseProgress {
  chapterIds: string[];
  updatedAt: string;
}

/** guideId → courseId → 进度 */
export type LearnProgress = Record<string, Record<string, CourseProgress>>;

/** 下发给导购端的题目（剥离正确答案与解析，防作弊） */
export type PublicQuestion = Omit<Question, 'options' | 'blanks' | 'answerText' | 'keywords' | 'solution'> & {
  options?: { id: string; content: string }[];
  blanks?: { key: string }[];
};
