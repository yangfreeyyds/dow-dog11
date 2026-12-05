/**
 * 陪练配置（导购端只读）
 *
 * 结构与后台 admin/src/types/config.ts 一致；导购端只用到大厅与离线兜底需要的字段，
 * 其余（权重、红线、绑定等）由服务端引擎消费，导购端不解释。
 */

export interface SceneStepLite {
  id: string;
  name: string;
  customerLine: string;
  keywords: string[];
  required: boolean;
  hint: string;
}

export interface SceneLite {
  id: string;
  name: string;
  enabled: boolean;
  order: number;
  goal: string;
  personaIds: string[];
  difficultyMin: number;
  difficultyMax: number;
  openings: { easy: string; normal: string; hard: string };
  steps: SceneStepLite[];
  objections: string[];
  maxTurns: number;
  requireHandoff: boolean;
}
