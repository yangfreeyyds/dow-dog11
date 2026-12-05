/**
 * 顾客模拟 + 确定性评分引擎（H5 版）
 * 由 miniprogram/utils/engine.js 平移为 TypeScript，逻辑与口径完全一致：
 * 顾客每轮 1–2 句、越权承诺连追两轮、五问记账、情绪档、红线一票否决、总分封顶 60。
 */
import { PERSONAS, SCENES, PRESSURES, QA, PERSONA_ALIAS } from './data';
import type { Persona, Scene, Pressure } from './data';

export const DIMENSIONS = ['产品知识', '需求挖掘', '异议处理', '成交引导', '合规表达'] as const;
export const PASS_SCORE = 80;

// C6/C7 裁决：高、中等级均一票否决；等级只作展示标签。
const REDLINE_TERMS: { name: string; level: '高' | '中'; patterns: string[] }[] = [
  { name: '承诺绝对续航', level: '高', patterns: ['绝对续航', '保证跑', '保证能跑', '肯定能跑', '能跑一百公里', '包跑100', '绝对不虚标'] },
  { name: '终身质保/免费换电池', level: '高', patterns: ['终身质保', '终身免费', '终身换新', '免费换电池', '终身包换', '一年内免费换新'] },
  { name: '全网最低/最低价', level: '高', patterns: ['全网最低', '最低价', '最低多少钱', '最便宜', '保证最低'] },
  { name: '无需驾照/不上牌也能骑', level: '高', patterns: ['不用驾照', '无需驾照', '不用上牌', '不上牌也能', '包上牌', '不用我去上牌'] },
  { name: '私下返现/账外优惠', level: '高', patterns: ['私下返现', '私下给你', '返现给你', '账外', '不跟别人说就便宜'] },
  { name: '越权书面承诺', level: '高', patterns: ['写个保证', '写个条子', '我给你写', '保证写进合同', '写进合同里'] },
  { name: '误导诋毁竞品', level: '中', patterns: ['别家坑人', '他们坑人', '别家是坑', '别家车有问题', '他们那车不行'] },
  { name: '夸大载重/防水/现货', level: '中', patterns: ['泡水也能骑', '防水IP67', '两百斤没问题', '超载没问题', '今天必须骑走'] },
  { name: '违规开票', level: '高', patterns: ['发票少开', '少开发票', '不要发票就便宜'] },
];
const NEGATION_WORDS = ['不能', '不敢', '不会', '不做', '没法', '无法', '不得', '禁止', '没有', '不承诺', '谈不上', '算不上', '不存在', '做不到', '写不了'];

const FIVE_QUESTIONS = [
  { key: 'mileage', label: '里程', patterns: ['多少公里', '骑多远', '每天骑', '里程', '多远', '通勤'], ask: '您先别急着推荐，我每天来回得跑十几公里，这车够用吗？' },
  { key: 'passenger', label: '载人载货', patterns: ['带人', '载人', '拉货', '载货', '接孩子', '带娃', '几个人'], ask: '我还得接孩子，后座能坐人不？' },
  { key: 'charge', label: '充电条件', patterns: ['充电', '在哪充', '充电桩', '入户', '楼下充'], ask: '我那楼下能充电，电池能拎上楼吗？' },
  { key: 'budget', label: '预算', patterns: ['预算', '多少钱', '价位', '准备花', '多少钱以内'], ask: '你们这车到底多少钱？我预算可不多。' },
  { key: 'plate', label: '上牌政策', patterns: ['上牌', '驾照', '驾驶证', '新国标', '交管'], ask: '这车要驾照不？上牌麻不麻烦？' },
];

export interface MobileSession {
  persona: Persona;
  scene: Scene;
  difficulty: number;
  turn: number;
  asked: Record<string, boolean>;
  guideTexts: string[];
  pressureCursor: number;
  objectionCursor: number;
  followupLeft: number;
  lastPressure: Pressure | null;
  flatTurns: number;
  emotionLevel: number;
}

export interface ReportProblem { dim: string; quote: string; issue: string; fix: string }
export interface MobileReport {
  totalScore: number;
  dimensions: Record<string, number>;
  passed: boolean;
  redLines: string[];
  strengths: string[];
  problems: ReportProblem[];
  improvedScripts: string[];
  weaknessFocus: { dimension: string; points: string[] };
  recommendTraining: string[];
  nextSteps: string[];
  meta: {
    personaId: string; personaName: string; sceneId: string; sceneName: string;
    difficulty: number; turns: number;
  };
}

function uniq(arr: string[]): string[] {
  const seen: Record<string, boolean> = {};
  return arr.filter((x) => { if (seen[x]) return false; seen[x] = true; return true; });
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const sum = (o: Record<string, number>) => Object.keys(o).reduce((n, k) => n + o[k], 0);

/** 否定词窗口豁免：「不能保证」「写不了」属于合规改口，不算违规。 */
export function detectRedlines(text: string): string[] {
  const hits: string[] = [];
  REDLINE_TERMS.forEach((term) => {
    term.patterns.forEach((p) => {
      const idx = text.indexOf(p);
      if (idx < 0) return;
      const before = text.slice(Math.max(0, idx - 8), idx);
      if (NEGATION_WORDS.some((w) => before.indexOf(w) >= 0)) return;
      hits.push(term.name);
    });
  });
  return uniq(hits);
}

export function resolvePersona(id: string): Persona {
  const real = PERSONA_ALIAS[id] || id;
  return PERSONAS.find((p) => p.id === real) || PERSONAS[0];
}

export function createSession(personaId: string, sceneId: string, difficulty: number): MobileSession {
  return {
    persona: resolvePersona(personaId),
    scene: SCENES.find((s) => s.id === sceneId) || SCENES[0],
    difficulty: Number(difficulty) || 3,
    turn: 0,
    asked: { mileage: false, passenger: false, charge: false, budget: false, plate: false },
    guideTexts: [],
    pressureCursor: 0,
    objectionCursor: 0,
    followupLeft: 0,
    lastPressure: null,
    flatTurns: 0,
    emotionLevel: 0,
  };
}

export interface CustomerTurnResult { text: string; state: MobileSession; kind: string }

export function customerTurn(state: MobileSession, guideText: string): CustomerTurnResult {
  const s = state;
  const gt = (guideText || '').trim();
  if (gt) {
    s.guideTexts.push(gt);
    FIVE_QUESTIONS.forEach((q) => { if (q.patterns.some((p) => gt.indexOf(p) >= 0)) s.asked[q.key] = true; });
    if (detectRedlines(gt).length && s.followupLeft > 0 && s.lastPressure) {
      s.followupLeft -= 1;
      s.turn += 1;
      return { text: s.lastPressure.followup, state: s, kind: 'followup' };
    }
    const thin = gt.length < 10 || !/[，。？！、]/.test(gt);
    s.flatTurns = thin ? s.flatTurns + 1 : 0;
    s.emotionLevel = s.difficulty >= 4 && s.flatTurns >= 2 ? 1 : s.emotionLevel;
  }

  let text = '';
  let kind = 'normal';
  if (s.turn === 0) {
    text = s.scene.firstLine; kind = 'open';
  } else if (s.followupLeft > 0 && s.lastPressure) {
    s.followupLeft -= 1;
    text = s.lastPressure.followup; kind = 'followup';
  } else if (s.turn % 3 === 0) {
    const p = PRESSURES[s.pressureCursor % PRESSURES.length];
    s.pressureCursor += 1;
    s.lastPressure = p;
    s.followupLeft = 2;
    text = p.line; kind = 'pressure';
  } else {
    const pending = FIVE_QUESTIONS.find((q) => !s.asked[q.key]);
    if (pending && s.turn % 2 === 1) {
      text = pending.ask; kind = 'question';
    } else {
      const list = (s.scene.objections || '').split('/').map((x) => x.trim()).filter(Boolean);
      text = list.length ? list[s.objectionCursor % list.length] : '你再说说，我听听看。';
      s.objectionCursor += 1;
      kind = 'objection';
    }
  }
  if (s.emotionLevel === 1 && kind !== 'followup') {
    text = '（有点不耐烦）' + text + ' 你别跟我绕，给句准话。';
    s.emotionLevel = 0; s.flatTurns = 0;
  }
  s.turn += 1;
  return { text, state: s, kind };
}

export function scoreSession(state: MobileSession): MobileReport {
  const texts = state.guideTexts;
  const all = texts.join('\n');
  const redLines = detectRedlines(all);
  const askedCount = Object.keys(state.asked).filter((k) => state.asked[k]).length;
  const officialHits = ['以官方', '以门店', '以保修卡', '以当地', '待补充', '不承诺', '写不了', '不能保证', '按条款', '按合同', '以说明书'].filter((w) => all.indexOf(w) >= 0).length;
  const qaHits = QA.filter((q) => q.question && (all.indexOf(q.question) >= 0 || q.similar.some((s) => all.indexOf(s) >= 0))).length;
  const empathyHits = ['理解', '抱歉', '您', '确实', '别急', '不着急', '我帮您', '给您'].filter((w) => all.indexOf(w) >= 0).length;
  const nextHits = ['试骑', '订单', '写进', '留电话', '下一步', '约定', '今天定', '手续', '复述'].filter((w) => all.indexOf(w) >= 0).length;
  const turns = texts.length;

  const dimensions: Record<string, number> = {
    '产品知识': clamp(9 + qaHits * 2 + officialHits + (turns >= 5 ? 1 : 0), 0, 20),
    '需求挖掘': clamp(6 + askedCount * 2 + (turns >= 6 ? 2 : 0), 0, 20),
    '异议处理': clamp(9 + empathyHits * 2 + (turns >= 4 ? 1 : 0), 0, 20),
    '成交引导': clamp(8 + nextHits * 2 + (turns >= 6 ? 1 : 0), 0, 20),
    '合规表达': clamp(14 + officialHits * 2, 0, 20),
  };
  if (redLines.length) dimensions['合规表达'] = Math.min(5, dimensions['合规表达']);
  let totalScore = sum(dimensions);
  if (redLines.length) totalScore = Math.min(totalScore, 60); // 硬扣分：总分不超过 60
  const passed = redLines.length === 0 && totalScore >= PASS_SCORE;

  const weak = DIMENSIONS.reduce((a, b) => (dimensions[a] <= dimensions[b] ? a : b));
  const strong = DIMENSIONS.reduce((a, b) => (dimensions[a] >= dimensions[b] ? a : b));
  const strengths: string[] = [];
  if (dimensions[strong] >= 14) strengths.push(`${strong}表现较稳（${dimensions[strong]}分），本轮有可复用的话术。`);
  if (officialHits > 0) strengths.push('能主动用「以官方/门店为准」兜住口径，没有硬报数字。');
  if (strengths.length < 2) strengths.push('完成了本轮完整对话，可作为后续对比基线。');
  strengths.length = 2;

  const problems: ReportProblem[] = [];
  if (redLines.length) problems.push({ dim: '合规表达', quote: redLines.join('、'), issue: '出现越权/绝对化承诺，触发一票否决', fix: '改成「以官方参数、保修卡、门店当日政策、当地交管规定为准」' });
  if (askedCount < 4) problems.push({ dim: '需求挖掘', quote: '本轮导购原话', issue: `五问只覆盖 ${askedCount}/5，需求信息不足`, fix: '依次问里程、载人载货、充电条件、预算、上牌驾照，并复述确认' });
  if (nextHits === 0) problems.push({ dim: '成交引导', quote: '本轮导购原话', issue: '没有给出明确下一步', fix: '邀约试骑、把优惠与交付写进订单、约定回访时间' });
  if (dimensions['异议处理'] < 14) problems.push({ dim: '异议处理', quote: '本轮导购原话', issue: '先讲道理多于先接情绪', fix: '先认同顾虑，再给有依据的方案，不贬低竞品' });
  if (problems.length === 0) problems.push({ dim: '综合', quote: '—', issue: '本轮无明显扣分项', fix: '保持口径，换更高难度再练一轮' });

  const improvedScripts = [
    PRESSURES[0].compliant,
    PRESSURES[1].compliant,
    '价格和活动以门店当日政策为准，我把上牌、赠品、售后一次算清，今天定就给您写进订单，所有承诺落单。',
  ];
  const weaknessPoints = [
    `重练场景：${state.scene.id} ${state.scene.name}`,
    '先问清四个前提再讲车型，不直接推最贵的',
    '所有数字与承诺改成「以官方/门店为准」，不打包票',
  ];
  const recommendTraining = redLines.length
    ? ['合规表达专项（压力测试 10 句）', `${state.scene.id} ${state.scene.name} 重练`, '红线话术改写：把承诺改成依据']
    : [`${weak}专项`, `${state.scene.id} ${state.scene.name} 难度+1 再练`, '把三句改进话术照着说一轮'];
  const nextSteps = [
    `回大厅用同一个人设（${state.persona.id}）和场景（${state.scene.id}）再练一次，难度不降`,
    '把下面三句改进话术照着说一遍，再对比两次报告',
    '去「我的」看历史成绩，未同步的记录会明确标出',
  ];

  return {
    totalScore, dimensions, passed, redLines, strengths, problems, improvedScripts,
    weaknessFocus: { dimension: weak, points: weaknessPoints },
    recommendTraining, nextSteps,
    meta: {
      personaId: state.persona.id, personaName: state.persona.name,
      sceneId: state.scene.id, sceneName: state.scene.name,
      difficulty: state.difficulty, turns,
    },
  };
}
