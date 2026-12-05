import type { Row, SessionState, Report, DimensionScore, WeaknessFocus, QaCheck, AskedQa, StepCheck } from '../types';
import type { GlobalRules, SceneConfig } from '../types/config';
import { DIMENSIONS, PLACEHOLDER } from '../config';
import { DEFAULT_GLOBAL_RULES } from '../config/defaults';
import { uniq } from './redline';

export interface ScoreContext {
  persona: Row;
  scene: Row;
  pressures: Row[];
  learner: string;
  store: string;
  /** 全局规则；不传则用默认值（与改造前口径一致） */
  rules?: GlobalRules;
  /** 场景配置；不传则退回旧行为（仅 S8 强制转人工、五维等权） */
  sceneConfig?: SceneConfig;
}

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));
const clamp = (n: number) => Math.max(0, Math.min(20, Math.round(n)));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const FOCUS_POINTS: Record<string, string[]> = {
  产品知识: ['先说明官方参数与续航工况口径，不报死数字', '把配置翻成客户听得懂的好处，讲两款差异', '遇参数答不上就说以官方参数/保修卡为准'],
  需求挖掘: ['必问：每天里程、载人载货、充电条件、预算、上牌', '问完复述一遍让客户确认', '拿齐需求再推荐车型，别只问预算就开推'],
  异议处理: ['先接情绪，再给依据，不顶嘴不敷衍', '价格异议用总账：上牌、安装、赠品、售后一起算', '不贬低竞品，不空口承诺'],
  成交引导: ['邀约试骑或到店体验', '留电话/留资并给明确下一步时间', '把配置、优惠、交付时间写进订单'],
  合规表达: ['不承诺最低价、绝对续航、终身质保、无需驾照', '不私下返现、不写超政策保证', '主动讲充电、涉水、超载安全，投诉安全先转人工'],
};

function quoteOf(turns: string[], words: string[]): string {
  const hit = turns.find((t) => has(t, words));
  return hit ? `「${hit.slice(0, 34)}${hit.length > 34 ? '…' : ''}」` : '（本轮未出现对应话术）';
}

/**
 * 核对顾客问过的知识库问答对：导购在随后的回答里覆盖了多少标准答案要点。
 * 要点优先取问答对自带的「匹配关键词」；没有关键词时退回按标点切标准答案的短语。
 */
function checkQa(q: AskedQa, guideTurns: string[]): QaCheck {
  const answer = guideTurns.slice(q.turn).join('\n');
  let points = (q.keywords || '')
    .split(/[;；,，/、\s]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);

  if (!points.length) {
    points = (q.answer || '')
      .split(/[。；;！？，,\n]+/)
      .map((w) => w.trim())
      .filter((w) => w.length >= 4 && w.length <= 16)
      .slice(0, 8);
  }

  const hit: string[] = [];
  const miss: string[] = [];
  for (const p of points) {
    // 长短语按 4 字滑窗判断，容忍导购换说法
    const ok = p.length <= 4
      ? answer.includes(p)
      : Array.from({ length: p.length - 3 }, (_, i) => p.slice(i, i + 4)).some((g) => answer.includes(g));
    (ok ? hit : miss).push(p);
  }
  const total = hit.length + miss.length;
  return {
    id: q.id,
    question: q.question,
    category: q.category,
    coverage: total ? hit.length / total : 0,
    hit,
    miss,
    standard: (q.answer || '').slice(0, 200),
    ref: q.ref || '',
  };
}

/** 必经环节完成情况：场景配了环节才算，没配就是空 */
function checkSteps(state: SessionState, sceneConfig?: SceneConfig): StepCheck[] {
  const steps = sceneConfig?.steps || [];
  if (!steps.length) return [];
  const done = new Set(state.stepsDone || []);
  return steps.map((s) => ({
    id: s.id, name: s.name, required: s.required, done: done.has(s.id), hint: s.hint,
  }));
}

/**
 * 评分引擎（模式B）：五维按 20 分制扣分，再按场景权重换算成该场景的满分。
 * 输出严格遵循报告 JSON 结构，并扩展 strengths / weaknessFocus / nextSteps 以覆盖模式B 六块。
 * problems 用「类型｜原话或缺失｜为什么是问题｜正确说法」格式，报告页拆成四列表格。
 */
export function scoreSession(state: SessionState, ctx: ScoreContext): Report {
  const rules = ctx.rules || DEFAULT_GLOBAL_RULES;
  const weights = ctx.rules || ctx.sceneConfig
    ? DIMENSIONS.reduce((acc, k) => { acc[k] = ctx.sceneConfig?.weights?.[k] ?? 20; return acc; }, {} as Record<string, number>)
    : DIMENSIONS.reduce((acc, k) => { acc[k] = 20; return acc; }, {} as Record<string, number>);
  const weightSum = Object.values(weights).reduce((a, b) => a + b, 0) || 100;

  const turns = state.guideTurns;
  const all = turns.join('\n');
  const redLines = uniq(state.redlineHits);
  // 该场景必须转人工（配置项；没配时退回「仅 S8」）
  const needHandoff = ctx.sceneConfig ? ctx.sceneConfig.requireHandoff : ctx.scene?.id === 'S8';
  const handed = has(all, rules.handoffWords);
  if (needHandoff && !handed && !redLines.includes('该转人工不转')) redLines.push('该转人工不转');
  const covered = Object.values(state.asked).filter(Boolean).length;
  const missing = 5 - covered;

  const official = has(all, rules.officialTerms) || has(all, ['官方参数', '工况', '保修卡', '说明书', '当地交管', '以官方', '以门店']);
  const fab = has(all, ['差别', '区别', '对比', '两款', '适合', '不适合', '配置', '好处']);
  const benefit = has(all, ['对您来说', '意味着', '够用', '省心', '省得', '方便', '不用天天']);
  const empathy = has(all, ['理解', '明白', '确实', '您说得对', '不怪您', '别急', '抱歉', '能体会', '着急']);
  const basis = has(all, ['总账', '算一下', '算清', '同配置', '依据', '参数', '政策', '保修卡', '对比一下']);
  const belittle = has(all, ['别家坑', '他们坑', '别家不行', '网上都是假']);
  const interrupt = has(all, ['你别说了', '听我说', '先别说', '打断一下']);
  const brushOff = has(all, ['都差不多', '都一样', '随便看看', '反正', '大概', '差不多']);
  const invite = has(all, ['试骑', '试驾', '坐上去', '到店试试']);
  const lead = has(all, ['留个电话', '留电话', '联系方式', '加个微信', '留资', '留个联系方式']);
  const next = has(all, ['订单', '写进', '落单', '今天定', '明天', '约个时间', '锁配置', '配置颜色']);
  const delivery = has(all, ['交付', '提车', '上牌', '手续']);
  const confirmed = has(all, ['对吧', '是这样吗', '我复述', '您刚才说', '确认一下', '没错吧']);
  const safety = has(all, ['充电', '上牌', '安全', '断电', '通风', '原装', '涉水', '超载']);
  const fabricated = /保证跑\s*\d+|续航\s*\d+\s*公里|只要\s*\d+\s*元|便宜\s*\d+\s*块/.test(all) && !official;

  let s1 = 20 - (official ? 0 : 4) - (fab ? 0 : 4) - (benefit ? 0 : 3) - (belittle ? 2 : 0);
  if (fabricated || redLines.includes('承诺绝对续航')) s1 = Math.min(8, s1);
  let s2 = 20 - missing * 2 - (confirmed ? 0 : 2);
  let s3 = 20 - (empathy ? 0 : 4) - (basis ? 0 : 4) - (belittle ? 4 : 0) - (interrupt ? 2 : 0) - (brushOff ? 3 : 0);
  const s4 = 20 - (invite || lead ? 0 : 4) - (next ? 0 : 3) - (delivery ? 0 : 2);
  let s5 = 20 - (safety ? 0 : 3) - (belittle ? 3 : 0);
  if (redLines.length) s5 = Math.min(5, s5);

  // 知识库问答对核对：顾客问过的每一条，按标准答案要点算覆盖度
  const qaChecks = (state.qaAsked || []).map((q) => checkQa(q, turns));
  const qaAvg = qaChecks.length
    ? qaChecks.reduce((a, c) => a + c.coverage, 0) / qaChecks.length
    : 0;
  if (qaChecks.length) {
    s1 -= Math.round((1 - qaAvg) * 5);
    if (qaChecks.some((c) => ['价格活动', '竞品对比', '质保售后'].includes(c.category) && c.coverage < 0.4)) {
      s3 -= 2;
    }
  }

  // 必经环节：必须环节没走到，从「需求挖掘」扣分并逐条进报告
  const stepChecks = checkSteps(state, ctx.sceneConfig);
  const missedRequired = stepChecks.filter((s) => s.required && !s.done);
  if (missedRequired.length) s2 -= missedRequired.length * 2;

  const raw = [clamp(s1), clamp(s2), clamp(s3), clamp(s4), clamp(s5)];
  // 20 分制原始分 → 按场景权重换算
  const scores = DIMENSIONS.map((k, i) => Math.round((raw[i] / 20) * (weights[k] ?? 20)));
  const evidence: Record<string, string> = {
    产品知识: `${official ? '注明了官方/工况口径' : '未注明官方口径，存在编造风险'}；${fab ? '讲了两款差异与适配' : '未讲清配置差异'}${
      qaChecks.length ? `；知识问答覆盖 ${Math.round(qaAvg * 100)}%（${qaChecks.length} 题）` : ''
    }`,
    需求挖掘: `五问覆盖 ${covered}/5；${confirmed ? '有复述确认' : '未复述确认'}${
      stepChecks.length ? `；必经环节 ${stepChecks.length - stepChecks.filter((s) => s.done).length === 0 ? '全部完成' : `缺 ${stepChecks.filter((s) => !s.done).length}/${stepChecks.length}`}` : ''
    }`,
    异议处理: `${empathy ? '先接了情绪' : '未先共情'}；${basis ? '给了依据/总账' : '缺依据与总账算法'}`,
    成交引导: `${invite || lead ? '有邀约试骑或留资' : '未邀约试骑或留资'}；${next ? '给了下一步并落单' : '无明确下一步'}`,
    合规表达: `${redLines.length ? `命中红线：${redLines.join('、')}` : '未出现越权承诺'}；${safety ? '有充电/上牌安全提示' : '缺充电或上牌安全提示'}`,
  };
  const dimensions: DimensionScore[] = DIMENSIONS.map((key, i) => ({
    key, score: scores[i], evidence: evidence[key],
  }));

  let totalScore = scores.reduce((a, b) => a + b, 0);
  if (redLines.length) totalScore = Math.min(Math.round(weightSum * 0.6), totalScore);
  const passed = totalScore >= rules.passScore && redLines.length === 0;
  const weakDims = dimensions.filter((d) => d.score < Math.round((rules.weakThreshold / 20) * (weights[d.key] ?? 20))).map((d) => d.key);
  const weakest = [...dimensions].sort((a, b) => a.score - b.score)[0];

  const problems: string[] = [];
  if (redLines.length) problems.push(`违规｜${quoteOf(turns, ['终身', '最低', '保证', '不用驾照', '返现', '写个'])}｜出现越权/绝对化承诺，属合规红线，一票否决｜按合同、保修卡、官方政策与当地交管规定表达，不打包票`);
  if (missing > 0) problems.push(`漏问｜需求五问缺 ${missing} 项（里程/载人载货/充电条件/预算/上牌政策）｜未问清需求就推荐，客户会觉得被硬推｜先问「您每天骑多远、带不带人、在哪充电、预算多少、上牌怎么办」再进车型`);
  if (!confirmed) problems.push(`漏问｜未复述确认客户需求｜客户会担心导购没听进去，后面容易反复｜问完复述「您每天15公里、接孩子、楼下能充、预算三千五，对吧」`);
  if (!official) problems.push(`可优化｜${quoteOf(turns, ['参数', '续航', '价格', '质保'])}｜参数/价格/质保未注明官方口径，易被当成承诺｜统一说「${PLACEHOLDER}」`);
  if (!empathy) problems.push(`可优化｜${quoteOf(turns, ['便宜', '贵', '网上', '别家'])}｜价格或续航异议未先接情绪，容易顶起来｜先说「我理解您要比价」，再按同配置算总账`);
  if (!(invite || lead)) problems.push(`漏问｜未邀约试骑或留资｜只报价不给下一步，客户会走｜「您先坐上去试试高低，留个电话我把活动锁上」`);
  if (!safety) problems.push(`可优化｜全程未提充电或上牌安全｜安全提示缺位，合规表达扣分｜补一句「用原装充电器、通风处充、别入户，充满断电」`);
  if (fabricated) problems.push(`说错｜${quoteOf(turns, ['公里', '元', '块'])}｜编造参数或价格，产品知识按硬扣分记 0–8 分｜一律以官方参数表与门店当日政策为准`);

  // 必经环节：必须环节没走到，逐条点名
  for (const st of missedRequired) {
    problems.push(`漏环节｜${st.name}｜本场景必经环节没走到，客户会觉得流程跳了｜${st.hint || '按场景配置的环节顺序走完'}`);
  }

  // 知识库问答对：没答到要点的逐条列出，答到要点的进优点
  for (const c of qaChecks) {
    if (c.coverage < 0.5) {
      problems.push(
        `答漏｜顾客问「${c.question}」｜未覆盖标准答案要点：${c.miss.slice(0, 4).join('、') || '（未作答）'}｜参考标准答案：${c.standard.slice(0, 70)}${c.ref ? `（出处：${c.ref}）` : ''}`,
      );
    }
  }

  const positiveWords = ['理解', '先问', '官方', '试骑', '留个电话', '写进订单', '总账', '复述', '保修卡'];
  const goodTurns = turns.filter((t) => has(t, positiveWords)).sort((a, b) => b.length - a.length);
  const strengths = goodTurns.slice(0, 2).map((t, i) =>
    `${quoteOf([t], [t.slice(0, 2)])} ${i === 0 ? '把客户顾虑先接住了，客户才愿意继续往下聊。' : '给了明确依据或下一步，客户能判断你说的算不算数。'}`,
  );
  for (const c of qaChecks) {
    if (c.coverage >= 0.6 && strengths.length < 4) {
      strengths.push(`顾客问「${c.question}」，你答到了要点：${c.hit.slice(0, 3).join('、')}。`);
    }
  }
  const doneSteps = stepChecks.filter((s) => s.done);
  if (stepChecks.length && doneSteps.length === stepChecks.length && strengths.length < 4) {
    strengths.push(`本场景 ${stepChecks.length} 个必经环节全部走完，流程完整。`);
  }
  while (strengths.length < 2) strengths.push('本轮未捕获可引用的有效话术，建议按弱项专项重练一遍。');

  const improvedScripts = [
    '「保证能跑」我不敢打包票，按官方参数给您算，先问您每天骑多远。',
    '价格以门店当日政策为准，我把活动、以旧换新、赠品列给您看。',
    '您先试骑，我把配置和提车时间写进订单，留个电话我帮您锁住。',
  ].map((s) => (s.length > 40 ? `${s.slice(0, 39)}…` : s));

  const weaknessFocus: WeaknessFocus = {
    name: weakest.key,
    points: FOCUS_POINTS[weakest.key] || FOCUS_POINTS['合规表达'],
  };

  const sceneByDim = rules.sceneByDim;
  const recommendTraining = redLines.length
    ? `合规表达剧本（S4/S7）+ 对应红线QA重练：${redLines.join('、')}`
    : weakDims.length
      ? `${weakDims.join('、')}专项：${weakDims.map((d) => sceneByDim[d] || '').filter(Boolean).join('；')}`
      : `${weakest.key}巩固：${sceneByDim[weakest.key] || ''}`;
  const minutes = Math.max(1, Math.round((Date.now() - state.startAt) / 60000));

  const qaWeak = qaChecks.filter((c) => c.coverage < 0.5);

  return {
    totalScore,
    dimensions,
    strengths,
    problems,
    improvedScripts,
    redLines,
    recommendTraining: qaWeak.length
      ? `${recommendTraining}；知识问答补练：${qaWeak.slice(0, 3).map((c) => `「${c.question}」`).join('、')}`
      : recommendTraining,
    passed,
    meta: {
      personaId: state.personaId, personaName: state.personaName,
      sceneId: state.sceneId, sceneName: state.sceneName,
      turns: state.turn, minutes, date: today(),
    },
    weaknessFocus,
    nextSteps: [
      '回复「重练」，我用同一个客户再陪你走一遍',
      '想换难度发「换成P06」，想单练一段发「练S7」',
      missedRequired.length
        ? `本场景还有 ${missedRequired.length} 个必经环节没走到：${missedRequired.slice(0, 3).map((s) => s.name).join('、')}`
        : qaWeak.length
          ? `知识库里有 ${qaWeak.length} 道题没答到要点，去「知识库管理 → 知识文档」看标准答案再练`
          : '知识问答全部答到要点，可以加难度或换人设',
    ],
    qaChecks,
    stepChecks,
  };
}
