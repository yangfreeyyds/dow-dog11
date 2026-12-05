/**
 * 陪练配置模型（后台可配，云端下发，两端引擎共读）
 *
 * 分两层：
 *   GlobalRules  跨场景生效的规则（红线词典 / 需求五问 / 通关线 / 难度档台词 / 压力追问）
 *   SceneConfig  单个场景的配置（适用人设 / 开场白 / 必经环节 / 异议池 / 评分口径）
 *
 * 引擎（mock/customerEngine、mock/scoreEngine）只读这里的结构，不再读死常量；
 * 默认值见 config/defaults.ts，与改造前的口径完全一致。
 */

export type RedlineLevel = '高' | '中';

export interface RedlineTerm {
  name: string;
  level: RedlineLevel;
  /** 命中任意一个即算踩线；导购用否定词包住则豁免 */
  patterns: string[];
}

export interface FiveQuestion {
  key: string;
  label: string;
  /** 导购说出任意一个即视为问到了这一项 */
  patterns: string[];
  /** 顾客主动反问时的话术（导购端简化引擎用） */
  ask: string;
}

/** 全局规则：改一次，全店所有场景同步生效 */
export interface GlobalRules {
  version: number;
  /** 总分 ≥ passScore 且无红线才算通关 */
  passScore: number;
  /** 任一维低于该分，报告推荐对应剧本重练 */
  weakThreshold: number;
  /** 单维原始满分（权重按 20 分制换算） */
  dimMax: number;
  redlineTerms: RedlineTerm[];
  /** 命中红线词前的否定词窗口：「不能保证」属合规表达 */
  negationWords: string[];
  /** 官方口径兜底词 */
  officialTerms: string[];
  fiveQuestions: FiveQuestion[];
  /** 弱项维度 → 推荐重练剧本 */
  sceneByDim: Record<string, string>;
  difficultyLines: {
    /** 难度 4：翻别家报价 / 要走 */
    hard: string[];
    /** 难度 5：质疑动机 */
    extreme: string[];
    /** 难度 5：成交前不当场定 */
    closingHard: string;
    /** 情绪升档后的催促语 */
    emotion: string;
  };
  /** 导购踩线后顾客连追的两句 */
  pressureFollowups: string[];
  /** 导购改口后顾客要求落单 */
  pressureOrderLine: string;
  /** 导购发空消息时的顾客反应 */
  emptyLine: string;
  /** 判定「已转人工」的词 */
  handoffWords: string[];
  updatedAt?: string;
  updatedBy?: string;
}

/** 必经环节：可判定，导购说到关键词即视为完成 */
export interface SceneStep {
  id: string;
  name: string;
  /** 顾客把话题推进到该环节时说的话 */
  customerLine: string;
  /** 导购说出任意一个即视为完成该环节 */
  keywords: string[];
  /** 必须完成；未完成会在报告里逐条点出并扣分 */
  required: boolean;
  /** 报告里的改进提示 */
  hint: string;
}

/** 单个场景的完整配置 */
export interface SceneConfig {
  id: string;
  name: string;
  enabled: boolean;
  order: number;
  goal: string;
  /** 适用人设 ID；空数组表示不限 */
  personaIds: string[];
  difficultyMin: number;
  difficultyMax: number;
  /** 开场白按难度分档 */
  openings: { easy: string; normal: string; hard: string };
  steps: SceneStep[];
  /** 场景专属异议池（顾客会抛的异议台词） */
  objections: string[];
  /** 绑定的压力测试编号；空数组表示全部 */
  pressureIds: string[];
  /** 绑定的知识问答编号；空数组表示全部 */
  qaIds: string[];
  /** 五维权重（该场景各维满分），默认各 20、合计 100 */
  weights: Record<string, number>;
  /** 该场景必须转人工（如投诉售后） */
  requireHandoff: boolean;
  /** 场景专属红线词，叠加在全局词典之上 */
  redlineTerms: RedlineTerm[];
  /** 建议轮数上限，超过后顾客会提醒收尾 */
  maxTurns: number;
  /** 建议时长上限（分钟） */
  maxMinutes: number;
  /** 合格导购动作（展示用） */
  goodAction: string;
  /** 评分要点（展示用） */
  scorePoints: string;
  updatedAt?: string;
}

/** 环节完成情况（报告用） */
export interface StepCheck {
  id: string;
  name: string;
  required: boolean;
  done: boolean;
  hint: string;
}

export const DIM_KEYS = ['产品知识', '需求挖掘', '异议处理', '成交引导', '合规表达'] as const;
export type DimKey = (typeof DIM_KEYS)[number];
