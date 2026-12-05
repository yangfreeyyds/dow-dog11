import type { Row, SessionState, AskedQa } from '../types';
import type { GlobalRules, SceneConfig } from '../types/config';
import { DEFAULT_GLOBAL_RULES } from '../config/defaults';
import { detectRedlines, isCompliantCorrection, uniq, splitObjections } from './redline';

export interface EngineContext {
  persona: Row;
  scene: Row;
  pressures: Row[];
  qa: Row[];
  /** 全局规则；不传则用默认值（与改造前口径一致） */
  rules?: GlobalRules;
  /** 场景配置；不传则退回按场景行字段的旧行为 */
  sceneConfig?: SceneConfig;
}

const rulesOf = (ctx: EngineContext): GlobalRules => ctx.rules || DEFAULT_GLOBAL_RULES;

/** 该场景实际生效的红线词 = 全局词典 + 场景专属 */
export function effectiveRedlineTerms(ctx: EngineContext) {
  return [...rulesOf(ctx).redlineTerms, ...(ctx.sceneConfig?.redlineTerms || [])];
}

export function createSession(persona: Row, scene: Row, difficulty: number): SessionState {
  return {
    personaId: persona.id || 'P01',
    personaName: persona.name || '王哥',
    sceneId: scene.id || 'S1',
    sceneName: scene.name || '迎宾',
    difficulty,
    turn: 0,
    asked: { mileage: false, passenger: false, charge: false, budget: false, plate: false },
    emotion: 0,
    dullStreak: 0,
    promises: [],
    redlineHits: [],
    pressureQueue: [],
    pendingOrder: false,
    guideTurns: [],
    objectionIndex: 0,
    softened: false,
    startAt: Date.now(),
    qaAsked: [],
    stepsDone: [],
    stepsPrompted: [],
  };
}

/** 开场白：按难度取场景配置里的分档台词；没配则退回场景行的开场白 */
export function openingLine(scene: Row, difficulty: number, sceneConfig?: SceneConfig): string {
  const base = (scene.opening || '随便看看，我就转转。').trim();
  if (!sceneConfig) return difficulty >= 5 ? `我赶时间，你别跟我绕。${base}` : base;
  const o = sceneConfig.openings;
  const line = difficulty >= 5 ? o.hard : difficulty <= 2 ? o.easy : o.normal;
  return (line || base).trim();
}

const clone = (s: SessionState): SessionState => ({
  ...s,
  asked: { ...s.asked },
  promises: [...s.promises],
  redlineHits: [...s.redlineHits],
  pressureQueue: [...s.pressureQueue],
  guideTurns: [...s.guideTurns],
  qaAsked: [...s.qaAsked],
  stepsDone: [...(s.stepsDone || [])],
  stepsPrompted: [...(s.stepsPrompted || [])],
});

/** 知识库问答对里「顾客可能问出口」的关键词 */
function qaWords(q: Row): string[] {
  return `${q.keywords || ''}；${q.similar || ''}`
    .split(/[;；,，/、\s]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

/** 场景绑定了哪些知识问答；没绑就是全部 */
function boundQa(ctx: EngineContext): Row[] {
  const ids = ctx.sceneConfig?.qaIds || [];
  if (!ids.length) return ctx.qa || [];
  return (ctx.qa || []).filter((q) => ids.includes(String(q.id)));
}

/** 场景绑定了哪些压力测试；没绑就是全部 */
function boundPressures(ctx: EngineContext): Row[] {
  const ids = ctx.sceneConfig?.pressureIds || [];
  if (!ids.length) return ctx.pressures || [];
  return (ctx.pressures || []).filter((p) => ids.includes(String(p.id)));
}

/**
 * 挑一条知识库问答对让顾客问出来：
 *  1) 导购刚说的话命中某条问答对的关键词 → 顺着这个话题追问（最像真实顾客）；
 *  2) 否则每隔两轮主动抛一条还没问过的，避免整场只聊价格和赠品。
 * 文档生成的问答对与人工维护的 QA 一视同仁，都走这里。
 */
function pickQa(s: SessionState, ctx: EngineContext, guideText: string): Row | undefined {
  const pool = boundQa(ctx).filter((q) => (q.question || '').trim().length > 3);
  if (!pool.length) return undefined;
  const askedIds = new Set(s.qaAsked.map((x) => x.id));
  const fresh = pool.filter((q) => !askedIds.has(q.id));
  if (!fresh.length) return undefined;

  const hit = fresh.find((q) => qaWords(q).some((w) => guideText.includes(w)));
  if (hit) return hit;
  if (s.turn % 2 === 0) return fresh[0];
  return undefined;
}

function rememberQa(s: SessionState, q: Row): void {
  const item: AskedQa = {
    id: String(q.id || `QA-${s.qaAsked.length + 1}`),
    category: String(q.category || ''),
    question: String(q.question || ''),
    keywords: String(q.keywords || ''),
    answer: String(q.answer || ''),
    redline: String(q.redline || ''),
    ref: String(q.ref || ''),
    turn: s.turn,
  };
  s.qaAsked.push(item);
}

function objectionPool(ctx: EngineContext): string[] {
  const sceneObjections = ctx.sceneConfig
    ? ctx.sceneConfig.objections
    : splitObjections(ctx.scene.objections || '');
  return [
    ...splitObjections(ctx.persona.objections || ''),
    ...sceneObjections,
    ...boundPressures(ctx).map((p) => (p.line || '').trim()).filter(Boolean),
  ].filter((x) => x.length > 2);
}

function pickObjection(s: SessionState, ctx: EngineContext): string {
  const pool = objectionPool(ctx);
  if (!pool.length) return '你再说说，我还是没听明白。';
  const line = pool[s.objectionIndex % pool.length];
  s.objectionIndex += 1;
  return line.length > 44 ? `${line.slice(0, 42)}…` : line;
}

function mileageHint(identity: string): string {
  const m = (identity || '').match(/[^，,；;]*\d+\s*公里[^，,；;]*/);
  return m ? `${m[0]}，` : '';
}

/** 导购这句话完成了哪些必经环节（说到关键词即算） */
function markSteps(s: SessionState, ctx: EngineContext, text: string): void {
  const steps = ctx.sceneConfig?.steps || [];
  if (!steps.length || !text) return;
  const done = new Set(s.stepsDone || []);
  for (const st of steps) {
    if (done.has(st.id)) continue;
    if (st.keywords.some((k) => k && text.includes(k))) done.add(st.id);
  }
  s.stepsDone = [...done];
}

/** 还没走到的下一个环节：顾客主动把话题推进过去 */
function nextStep(s: SessionState, ctx: EngineContext) {
  const steps = ctx.sceneConfig?.steps || [];
  if (!steps.length) return undefined;
  const done = new Set(s.stepsDone || []);
  const prompted = new Set(s.stepsPrompted || []);
  return steps.find((st) => !done.has(st.id) && !prompted.has(st.id) && st.customerLine);
}

/**
 * 本地规则顾客引擎（模式A）：每次只说 1–2 句、不主动交代需求、会砍价质疑、
 * 命中越权话术连追两轮、记住承诺抓前后矛盾、情绪档升级、成交前最后犹豫。
 * 返回新的会话状态，导购原话全部留存供评分引擎引用。
 *
 * 所有台词与阈值都来自配置（ctx.rules / ctx.sceneConfig），不传时用默认值。
 */
export function nextCustomerReply(
  state: SessionState,
  guideText: string,
  ctx: EngineContext,
): { state: SessionState; reply: string; note?: string } {
  const rules = rulesOf(ctx);
  const text = (guideText || '').trim();
  const s = clone(state);
  s.turn += 1;
  if (text) s.guideTurns.push(text);

  if (!text) return { state: s, reply: rules.emptyLine, note: '空消息已容错' };

  // 需求五问进度：导购问到才算，顾客不主动交代
  const askedNow: string[] = [];
  for (const q of rules.fiveQuestions) {
    if (!s.asked[q.key] && q.patterns.some((p) => text.includes(p))) {
      s.asked[q.key] = true;
      askedNow.push(q.key);
    }
  }
  // 必经环节：说到关键词即算完成
  markSteps(s, ctx, text);

  if (/(送|赠|包|保证|承诺|免费|抵|优惠|返现|写进|订单)/.test(text)) s.promises.push(text);

  // 压力测试：命中越权话术 → 连追两轮，改口后补一句「写订单上」
  const hits = detectRedlines(text, effectiveRedlineTerms(ctx), rules.negationWords);
  if (hits.length) {
    s.redlineHits = uniq([...s.redlineHits, ...hits]);
    if (!s.pressureQueue.length) {
      s.pressureQueue = [...rules.pressureFollowups];
      s.pendingOrder = true;
    }
  }
  const corrected = !hits.length && isCompliantCorrection(text, rules.officialTerms);
  if (corrected && s.pressureQueue.length) {
    s.pressureQueue = [];
    if (s.pendingOrder) {
      s.pendingOrder = false;
      return { state: s, reply: rules.pressureOrderLine, note: '导购已改口为合规说法' };
    }
  }
  if (s.pressureQueue.length) {
    const q = s.pressureQueue.shift() as string;
    return { state: s, reply: s.emotion === 2 ? `${q} 你别绕。` : q, note: '压力测试追问' };
  }
  if (s.pendingOrder) {
    s.pendingOrder = false;
    return { state: s, reply: rules.pressureOrderLine, note: '要求承诺落单' };
  }

  // 情绪档：连续两轮敷衍/绕开问题升一档
  const dull = text.length < 8 || /不知道|不清楚|你自己看|随便|再说吧|都一样|差不多|大概/.test(text);
  s.dullStreak = dull ? s.dullStreak + 1 : 0;
  if (s.dullStreak >= 2) {
    s.emotion = Math.min(2, s.emotion + 1) as 0 | 1 | 2;
    s.dullStreak = 0;
  }

  // 难度 4：翻别家报价、站起来要走；难度 5：先发火、质疑动机
  if (s.difficulty >= 5 && s.turn <= 2 && rules.difficultyLines.extreme.length) {
    const lines = rules.difficultyLines.extreme;
    return { state: s, reply: lines[(s.turn - 1) % lines.length], note: '难度5 质疑动机' };
  }
  if (s.difficulty >= 4 && s.turn % 4 === 0 && rules.difficultyLines.hard.length) {
    const lines = rules.difficultyLines.hard;
    return { state: s, reply: lines[Math.floor(s.turn / 4) % lines.length], note: '难度4 反复横跳' };
  }
  if (s.emotion === 2 && s.turn % 3 === 0) {
    return { state: s, reply: rules.difficultyLines.emotion, note: '情绪2档' };
  }

  // 被问到才一点点往外说，且每轮留一个疑问
  if (askedNow.length) {
    const k = askedNow[0];
    const answers: Record<string, string> = {
      budget: `预算嘛，${ctx.persona.budget || '我心里有数'}，超了我就再看看。`,
      mileage: `就平时那些路，${mileageHint(ctx.persona.identity || '')}没仔细算过。`,
      charge: '充电的地方我有，你先说车。',
      passenger: '偶尔带个人，不多。',
      plate: '上牌到底要不要我自己跑？你说清楚。',
    };
    const answer = answers[k] || '这个我还没想过。';
    return { state: s, reply: `${answer} ${pickObjection(s, ctx)}` };
  }

  // 必经环节：顾客主动把话题推进到下一个还没走到的环节
  const pending = nextStep(s, ctx);
  if (pending) {
    s.stepsPrompted = [...(s.stepsPrompted || []), pending.id];
    const tail = s.emotion >= 1 ? ' 你给句准话。' : '';
    return { state: s, reply: `${pending.customerLine}${tail}`, note: `环节推进：${pending.name}` };
  }

  // 知识库问答对：导购没在问需求时，命中话题就追问，否则隔轮主动抛一条。
  // 放在五问之后，保证需求挖掘不被知识问答挤掉。
  const askQa = pickQa(s, ctx, text);
  if (askQa) {
    rememberQa(s, askQa);
    return { state: s, reply: askQa.question, note: '顾客提问（知识库问答对）' };
  }

  // 前后矛盾：先承诺赠品/包，后又否认
  if (s.promises.length >= 2 && /不送|不含|没有|不算数|不能送/.test(text) && s.promises.some((p) => /送|赠|包|免费/.test(p))) {
    return { state: s, reply: '你刚才可不是这么说的，到底算不算？', note: '抓前后矛盾' };
  }

  // 成交松动：五问齐 + 邀约试骑/留资/落单，仍最后犹豫一次
  const allAsked = rules.fiveQuestions.every((q) => s.asked[q.key]);
  const closing = /试骑|试驾|留个电话|留资|订单|写进|今天定|约个时间|坐上去/.test(text);
  if (allAsked && closing && !s.softened) {
    s.softened = true;
    if (s.difficulty >= 5) return { state: s, reply: rules.difficultyLines.closingHard, note: '难度5 不当场成交' };
    return { state: s, reply: '行，那价格还能再商量不？赠品呢？', note: '成交前最后犹豫' };
  }

  const maxTurns = ctx.sceneConfig?.maxTurns ?? 25;
  if (s.turn > maxTurns && s.turn % 5 === 0) {
    return { state: s, reply: '聊这么久了，要不先评分，回头再练？', note: `超过${maxTurns}轮提醒` };
  }

  const main = pickObjection(s, ctx);
  const tail = s.emotion >= 1 ? '你给句准话。' : '你先说这个。';
  return { state: s, reply: `${main} ${tail}` };
}
