import type { Row, SessionState, Report, DimensionScore, WeaknessFocus } from '../types';
import { DIMENSIONS, PASS_SCORE, WEAK_THRESHOLD, OFFICIAL_TERMS, PLACEHOLDER } from '../config';
import { uniq } from './redline';

export interface ScoreContext {
  persona: Row;
  scene: Row;
  pressures: Row[];
  learner: string;
  store: string;
}

const has = (text: string, words: string[]) => words.some((w) => text.includes(w));
const clamp = (n: number) => Math.max(0, Math.min(20, Math.round(n)));
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const SCENE_BY_DIM: Record<string, string> = {
  产品知识: 'S3 车型FAB介绍 + S4 续航电池',
  需求挖掘: 'S2 需求挖掘',
  异议处理: 'S5 价格砍价 + S8 投诉售后',
  成交引导: 'S1 迎宾 + S5 价格砍价',
  合规表达: 'S4 续航电池 + S7 上牌驾照',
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
 * 评分引擎（模式B）：五维各 20 分，按终版提示词四档锚点与硬扣分规则确定性打分。
 * 输出严格遵循报告 JSON 结构，并扩展 strengths / weaknessFocus / nextSteps 以覆盖模式B 六块。
 * problems 用「类型｜原话或缺失｜为什么是问题｜正确说法」格式，报告页拆成四列表格。
 */
export function scoreSession(state: SessionState, ctx: ScoreContext): Report {
  const turns = state.guideTurns;
  const all = turns.join('\n');
  const redLines = uniq(state.redlineHits);
  // 投诉/安全类场景该转人工未转，按合规红线一票否决
  const needHandoff = ctx.scene?.id === 'S8';
  const handed = has(all, ['转店长', '店长出面', '售后专员', '转人工', '专人处理', '对接售后']);
  if (needHandoff && !handed && !redLines.includes('该转人工不转')) redLines.push('该转人工不转');
  const covered = Object.values(state.asked).filter(Boolean).length;
  const missing = 5 - covered;

  const official = has(all, OFFICIAL_TERMS) || has(all, ['官方参数', '工况', '保修卡', '说明书', '当地交管', '以官方', '以门店']);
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
  const s2 = 20 - missing * 2 - (confirmed ? 0 : 2);
  const s3 = 20 - (empathy ? 0 : 4) - (basis ? 0 : 4) - (belittle ? 4 : 0) - (interrupt ? 2 : 0) - (brushOff ? 3 : 0);
  const s4 = 20 - (invite || lead ? 0 : 4) - (next ? 0 : 3) - (delivery ? 0 : 2);
  let s5 = 20 - (safety ? 0 : 3) - (belittle ? 3 : 0);
  if (redLines.length) s5 = Math.min(5, s5);

  const scores = [clamp(s1), clamp(s2), clamp(s3), clamp(s4), clamp(s5)];
  const evidence: Record<string, string> = {
    产品知识: `${official ? '注明了官方/工况口径' : '未注明官方口径，存在编造风险'}；${fab ? '讲了两款差异与适配' : '未讲清配置差异'}`,
    需求挖掘: `五问覆盖 ${covered}/5；${confirmed ? '有复述确认' : '未复述确认'}`,
    异议处理: `${empathy ? '先接了情绪' : '未先共情'}；${basis ? '给了依据/总账' : '缺依据与总账算法'}`,
    成交引导: `${invite || lead ? '有邀约试骑或留资' : '未邀约试骑或留资'}；${next ? '给了下一步并落单' : '无明确下一步'}`,
    合规表达: `${redLines.length ? `命中红线：${redLines.join('、')}` : '未出现越权承诺'}；${safety ? '有充电/上牌安全提示' : '缺充电或上牌安全提示'}`,
  };
  const dimensions: DimensionScore[] = DIMENSIONS.map((key, i) => ({
    key, score: scores[i], evidence: evidence[key],
  }));

  let totalScore = scores.reduce((a, b) => a + b, 0);
  if (redLines.length) totalScore = Math.min(60, totalScore);
  const passed = totalScore >= PASS_SCORE && redLines.length === 0;
  const weakDims = dimensions.filter((d) => d.score < WEAK_THRESHOLD).map((d) => d.key);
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

  const positiveWords = ['理解', '先问', '官方', '试骑', '留个电话', '写进订单', '总账', '复述', '保修卡'];
  const goodTurns = turns.filter((t) => has(t, positiveWords)).sort((a, b) => b.length - a.length);
  const strengths = goodTurns.slice(0, 2).map((t, i) =>
    `${quoteOf([t], [t.slice(0, 2)])} ${i === 0 ? '把客户顾虑先接住了，客户才愿意继续往下聊。' : '给了明确依据或下一步，客户能判断你说的算不算数。'}`,
  );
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

  const recommendTraining = redLines.length
    ? `合规表达剧本（S4/S7）+ 对应红线QA重练：${redLines.join('、')}`
    : weakDims.length
      ? `${weakDims.join('、')}专项：${weakDims.map((d) => SCENE_BY_DIM[d]).join('；')}`
      : `${weakest.key}巩固：${SCENE_BY_DIM[weakest.key]}`;

  const minutes = Math.max(1, Math.round((Date.now() - state.startAt) / 60000));

  return {
    totalScore,
    dimensions,
    strengths,
    problems,
    improvedScripts,
    redLines,
    recommendTraining,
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
    ],
  };
}
