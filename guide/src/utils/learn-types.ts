/**
 * 教学 · 考试 类型（导购端只读）
 *
 * 与后台 admin/src/types/learn.ts 对应；导购端只拿到题面与选项，
 * 正确答案与解析在交卷后才由服务端返回。
 */

export interface ChapterLite {
  id: string;
  title: string;
  content: string;
  keyPoints: string[];
  questionCount: number;
  sceneIds: string[];
  pending: boolean;
  done: boolean;
}

export interface PaperLite {
  id: string;
  name: string;
  desc: string;
  durationMinutes: number;
  passScore: number;
  maxAttempts: number;
  usedAttempts: number;
}

export interface CourseLite {
  id: string;
  name: string;
  goal: string;
  order: number;
  requireStudyBeforeExam: boolean;
  sceneIds: string[];
  chapters: ChapterLite[];
  progress: { done: number; total: number };
  paper: PaperLite | null;
  bestScore: number | null;
  passed: boolean;
}

export interface AttemptLite {
  id: string;
  paperId: string;
  paperName: string;
  courseId: string;
  score: number;
  passed: boolean;
  weakDims: string[];
  recommendedScenes: string[];
  submittedAt: string;
}

export interface PublicOption { id: string; content: string }
export interface PublicBlank { key: string }

export interface PublicQuestion {
  id: string;
  type: 'choice' | 'judge' | 'blank' | 'text';
  content: string;
  dim: string;
  chapterId?: string;
  tags: string[];
  pending: boolean;
  enabled: boolean;
  multiple?: boolean;
  options?: PublicOption[];
  blanks?: PublicBlank[];
}

export interface ExamStart {
  attemptId: string;
  startedAt: string;
  paper: { id: string; name: string; desc: string; durationMinutes: number; passScore: number };
  course: { id: string; name: string } | null;
  questions: PublicQuestion[];
}

export interface ReviewItem {
  id: string;
  type: PublicQuestion['type'];
  content: string;
  dim: string;
  multiple?: boolean;
  options?: { id: string; content: string; correct: boolean }[];
  blanks?: { key: string; answer: string; regex?: boolean }[];
  answerText?: string;
  keywords?: string[];
  solution?: string;
  rate: number;
}

export interface DimScore { got: number; max: number; rate: number }

export interface ExamResult {
  id: string;
  paperId: string;
  paperName: string;
  courseId: string;
  questionIds: string[];
  answers: Record<string, unknown>;
  score: number;
  passed: boolean;
  dimScores: Record<string, DimScore>;
  wrongIds: string[];
  weakDims: string[];
  recommendedScenes: string[];
  durationSec: number;
  submittedAt: string;
}
