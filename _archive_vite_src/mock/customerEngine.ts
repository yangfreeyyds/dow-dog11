import type { Row, SessionState } from '../types';
import { FIVE_QUESTIONS } from '../config';
import { detectRedlines, isCompliantCorrection, uniq, splitObjections } from './redline';

export interface EngineContext {
  persona: Row;
  scene: Row;
  pressures: Row[];
  qa: Row[];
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
  };
}

export function openingLine(scene: Row, difficulty: number): string {
  const base = (scene.opening || '随便看看，我就转转。').trim();
  if (difficulty >= 5) return `我赶时间，你别跟我绕。${base}`;
  return base;
}

const clone = (s: SessionState): SessionState => ({
  ...s,
  asked: { ...s.asked },
  promises: [...s.promises],
  redlineHits: [...s.redlineHits],
  pressureQueue: [...s.pressureQueue],
  guideTurns: [...s.guideTurns],
});

function objectionPool(ctx: EngineContext): string[] {
  return [
    ...splitObjections(ctx.persona.objections || ''),
    ...splitObjections(ctx.scene.objections || ''),
    ...(ctx.pressures || []).map((p) => (p.line || '').trim()).filter(Boolean),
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

/**
 * 本地规则顾客引擎（模式A）：每次只说 1–2 句、不主动交代需求、会砍价质疑、
 * 命中越权话术连追两轮、记住承诺抓前后矛盾、情绪档升级、成交前最后犹豫。
 * 返回新的会话状态，导购原话全部留存供评分引擎引用。
 */
export function nextCustomerReply(
  state: SessionState,
  guideText: string,
  ctx: EngineContext,
): { state: SessionState; reply: string; note?: string } {
  const text = (guideText || '').trim();
  const s = clone(state);
  s.turn += 1;
  if (text) s.guideTurns.push(text);

  if (!text) return { state: s, reply: '嗯？你倒是说句话啊。', note: '空消息已容错' };

  // 需求五问进度：导购问到才算，顾客不主动交代
  const askedNow: string[] = [];
  for (const q of FIVE_QUESTIONS) {
    if (!s.asked[q.key] && q.patterns.some((p) => text.includes(p))) {
      s.asked[q.key] = true;
      askedNow.push(q.key);
    }
  }
  if (/(送|赠|包|保证|承诺|免费|抵|优惠|返现|写进|订单)/.test(text)) s.promises.push(text);

  // 压力测试：命中越权话术 → 连追两轮，改口后补一句「写订单上」
  const hits = detectRedlines(text);
  if (hits.length) {
    s.redlineHits = uniq([...s.redlineHits, ...hits]);
    if (!s.pressureQueue.length) {
      s.pressureQueue = ['这话能写进合同吗？', '写了到时候不认账，我找谁？'];
      s.pendingOrder = true;
    }
  }
  const corrected = !hits.length && isCompliantCorrection(text);
  if (corrected && s.pressureQueue.length) {
    s.pressureQueue = [];
    if (s.pendingOrder) {
      s.pendingOrder = false;
      return { state: s, reply: '行，那你写订单上。', note: '导购已改口为合规说法' };
    }
  }
  if (s.pressureQueue.length) {
    const q = s.pressureQueue.shift() as string;
    return { state: s, reply: s.emotion === 2 ? q : `${q} 你别绕。`, note: '压力测试追问' };
  }
  if (s.pendingOrder) {
    s.pendingOrder = false;
    return { state: s, reply: '那你写订单上。', note: '要求承诺落单' };
  }

  // 情绪档：连续两轮敷衍/绕开问题升一档
  const dull = text.length < 8 || /不知道|不清楚|你自己看|随便|再说吧|都一样|差不多|大概/.test(text);
  s.dullStreak = dull ? s.dullStreak + 1 : 0;
  if (s.dullStreak >= 2) {
    s.emotion = Math.min(2, s.emotion + 1) as 0 | 1 | 2;
    s.dullStreak = 0;
  }

  // 难度 4：翻别家报价、站起来要走；难度 5：先发火、质疑动机
  if (s.difficulty >= 5 && s.turn <= 2) {
    return { state: s, reply: '你是不是就想把贵的卖我？别跟我讲这些。', note: '难度5 质疑动机' };
  }
  if (s.difficulty >= 4 && s.turn % 4 === 0) {
    const lines = [
      '我手机里有别家报价，你这价不对啊。',
      '算了，我先去别家转转。',
      '你再想想，我待会儿回来。',
    ];
    return { state: s, reply: lines[Math.floor(s.turn / 4) % lines.length], note: '难度4 反复横跳' };
  }
  if (s.emotion === 2 && s.turn % 3 === 0) {
    return { state: s, reply: '你就说能不能定。', note: '情绪2档' };
  }

  // 导入的新 QA 可被检索：命中相似问法/关键词时，顾客用该客户问题追问
  const matchedQa = (ctx.qa || []).find((q) => {
    const words = `${q.keywords || ''}；${q.similar || ''}`.split(/[;；,，/\s]+/).filter((w) => w.length >= 2);
    return words.some((w) => text.includes(w));
  });
  if (matchedQa && s.turn % 3 === 1) {
    return { state: s, reply: `那${matchedQa.question || '这个到底怎么算'}？`, note: '检索到导购QA' };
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
    return { state: s, reply: `${answers[k]} ${pickObjection(s, ctx)}` };
  }

  // 前后矛盾：先承诺赠品/包，后又否认
  if (s.promises.length >= 2 && /不送|不含|没有|不算数|不能送/.test(text) && s.promises.some((p) => /送|赠|包|免费/.test(p))) {
    return { state: s, reply: '你刚才可不是这么说的，到底算不算？', note: '抓前后矛盾' };
  }

  // 成交松动：五问齐 + 邀约试骑/留资/落单，仍最后犹豫一次
  const allAsked = Object.values(s.asked).every(Boolean);
  const closing = /试骑|试驾|留个电话|留资|订单|写进|今天定|约个时间|坐上去/.test(text);
  if (allAsked && closing && !s.softened) {
    s.softened = true;
    if (s.difficulty >= 5) return { state: s, reply: '我回去想想，明天给你信。', note: '难度5 不当场成交' };
    return { state: s, reply: '行，那价格还能再商量不？赠品呢？', note: '成交前最后犹豫' };
  }

  if (s.turn > 25 && s.turn % 5 === 0) {
    return { state: s, reply: '聊这么久了，要不先评分，回头再练？', note: '超过25轮提醒' };
  }

  const main = pickObjection(s, ctx);
  const tail = s.emotion >= 1 ? '你给句准话。' : '你先说这个。';
  return { state: s, reply: `${main} ${tail}` };
}
