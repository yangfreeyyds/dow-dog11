/**
 * 手机 H5 端数据：直接复用项目已有的终版 CSV 原文（src/data/seed.ts）与容错解析器。
 * 不复制、不重写内容 —— 与电脑端知识库、原小程序随包数据出自同一份文本。
 */
import { SEED_CSV } from '../data/seed';
import { parseCSV } from '../storage/csv';

function mapCSV(text: string): Record<string, string>[] {
  const matrix = parseCSV(text);
  if (matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.trim());
  return matrix.slice(1).map((cells) => {
    const o: Record<string, string> = {};
    headers.forEach((h, i) => { o[h] = (cells[i] ?? '').trim(); });
    return o;
  }).filter((o) => Object.values(o).some(Boolean));
}

export interface Persona {
  id: string; name: string; identity: string; budget: string; need: string;
  personality: string; emotion: string; objection: string; signal: string;
  difficulty: number; background: string;
}
export interface Scene {
  id: string; name: string; goal: string; firstLine: string; steps: string;
  objections: string; goodAction: string; points: string;
}
export interface Pressure {
  id: string; line: string; type: string; trap: string;
  compliant: string; followup: string; level: string;
}
export interface QaItem {
  category: string; question: string; similar: string[]; answer: string; note: string;
}

export const PERSONAS: Persona[] = mapCSV(SEED_CSV.personas).map((r) => ({
  id: r['人设ID'], name: r['名称'], identity: r['身份'], budget: r['预算'],
  need: r['核心需求'], personality: r['性格'], emotion: r['情绪'],
  objection: r['典型异议'], signal: r['成交信号'],
  difficulty: Number(r['难度1-5']) || 3, background: r['背景'],
}));

export const SCENES: Scene[] = mapCSV(SEED_CSV.scenes).map((r) => ({
  id: r['场景ID'], name: r['场景名称'], goal: r['场景目标'],
  firstLine: r['顾客第一句话'], steps: r['必经环节（3-5个）'],
  objections: r['常见异议'], goodAction: r['合格导购动作'], points: r['评分要点'],
}));

export const PRESSURES: Pressure[] = mapCSV(SEED_CSV.pressures).map((r) => ({
  id: r['编号'], line: r['顾客台词'], type: r['诱导类型'], trap: r['踩线点'],
  compliant: r['合规应对（可照说）'], followup: r['顾客追问（不改口就追这一句）'],
  level: r['红线等级'],
}));

export const QA: QaItem[] = mapCSV(SEED_CSV.qa).map((r) => ({
  category: r['分类'], question: r['客户问题'],
  similar: (r['相似问法'] || '').split(';').filter(Boolean),
  answer: r['标准答案（示例模板，需用门店真实资料替换）'], note: r['备注/红线'],
}));

// C01–C06 → P01–P06 别名（C3 裁决：不改终版数据，仅映射）
export const PERSONA_ALIAS: Record<string, string> = {
  C01: 'P01', C02: 'P02', C03: 'P04', C04: 'P03', C05: 'P05', C06: 'P06',
};
