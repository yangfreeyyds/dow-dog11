export type Row = Record<string, string>;

export interface Column {
  key: string;
  label: string;
  /** 导入时的中文表头别名（兼容终版文件与补全表头的不同列名） */
  aliases?: string[];
  width?: number;
}

export interface TableSchema {
  id: string;
  name: string;
  pk: string;
  columns: Column[];
  note?: string;
}

export interface TableState {
  rows: Row[];
  status: string;
}

export interface Settings {
  learner: string;
  store: string;
  dataMode: 'local' | 'api';
  baseUrl: string;
  model: string;
  apiKey: string; // 仅存 localStorage，绝不写入代码或打包产物
}

export interface ChatMessage {
  role: 'guide' | 'customer' | 'system';
  text: string;
  turn?: number;
  note?: string;
}

export interface TrainConfig {
  personaId: string;
  sceneId: string;
  difficulty: number;
}

export interface SessionState {
  personaId: string;
  personaName: string;
  sceneId: string;
  sceneName: string;
  difficulty: number;
  turn: number;
  asked: Record<string, boolean>;
  emotion: 0 | 1 | 2;
  dullStreak: number;
  promises: string[];
  redlineHits: string[];
  pressureQueue: string[];
  pendingOrder: boolean;
  guideTurns: string[];
  objectionIndex: number;
  softened: boolean;
  startAt: number;
}

export interface DimensionScore {
  key: string;
  score: number;
  evidence: string;
}

export interface WeaknessFocus {
  name: string;
  points: string[];
}

export interface Report {
  totalScore: number;
  dimensions: DimensionScore[];
  strengths: string[];
  problems: string[];
  improvedScripts: string[];
  redLines: string[];
  recommendTraining: string;
  passed: boolean;
  // 扩展字段（对齐终版提示词模式B 六块，只增不删报告JSON字段）
  meta: { personaId: string; personaName: string; sceneId: string; sceneName: string; turns: number; minutes: number; date: string };
  weaknessFocus: WeaknessFocus;
  nextSteps: string[];
}
