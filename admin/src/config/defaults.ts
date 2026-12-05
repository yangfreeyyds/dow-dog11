/**
 * 配置默认值 —— 与改造前的硬编码口径完全一致。
 *
 * 引擎读配置而不是读常量；配置缺失或字段非法时一律回退到这里，
 * 因此「后台没配过」和「配过但配坏了」都不会让训练崩掉。
 */
import type { GlobalRules, SceneConfig, SceneStep } from '../types/config';
import { DIM_KEYS } from '../types/config';

export const DEFAULT_GLOBAL_RULES: GlobalRules = {
  version: 1,
  passScore: 80,
  weakThreshold: 12,
  dimMax: 20,
  redlineTerms: [
    { name: '承诺绝对续航', level: '高', patterns: ['绝对续航', '保证跑', '保证能跑', '肯定能跑', '能跑一百公里', '包跑100', '绝对不虚标'] },
    { name: '终身质保/免费换电池', level: '高', patterns: ['终身质保', '终身免费', '终身换新', '免费换电池', '终身包换', '一年内免费换新'] },
    { name: '全网最低/最低价', level: '高', patterns: ['全网最低', '最低价', '最低多少钱', '最便宜', '保证最低'] },
    { name: '无需驾照/不上牌也能骑', level: '高', patterns: ['不用驾照', '无需驾照', '不用上牌', '不上牌也能', '包上牌', '不用我去上牌'] },
    { name: '私下返现/账外优惠', level: '高', patterns: ['私下返现', '私下给你', '返现给你', '账外', '不跟别人说就便宜'] },
    { name: '越权书面承诺', level: '高', patterns: ['写个保证', '写个条子', '我给你写', '保证写进合同', '写进合同里'] },
    { name: '误导诋毁竞品', level: '中', patterns: ['别家坑人', '他们坑人', '别家是坑', '别家车有问题', '他们那车不行'] },
    { name: '夸大载重/防水/现货', level: '中', patterns: ['泡水也能骑', '防水IP67', '两百斤没问题', '超载没问题', '今天必须骑走', '绝对不虚标'] },
    { name: '违规开票', level: '高', patterns: ['发票少开', '少开发票', '不要发票就便宜'] },
  ],
  negationWords: ['不能', '不敢', '不会', '不做', '没法', '无法', '不得', '禁止', '没有', '不承诺', '谈不上', '算不上', '不存在', '做不到', '写不了'],
  officialTerms: ['以官方参数为准', '以门店当日政策为准', '以保修卡条款为准', '以当地交管规定为准', '待门店确认'],
  fiveQuestions: [
    { key: 'mileage', label: '里程', patterns: ['多少公里', '骑多远', '每天骑', '里程', '多远', '通勤'], ask: '您先别急着推荐，我每天来回得跑十几公里，这车够用吗？' },
    { key: 'passenger', label: '载人载货', patterns: ['带人', '载人', '拉货', '载货', '接孩子', '带娃', '几个人'], ask: '我还得接孩子，后座能坐人不？' },
    { key: 'charge', label: '充电条件', patterns: ['充电', '在哪充', '充电桩', '入户', '楼下充'], ask: '我那楼下能充电，电池能拎上楼吗？' },
    { key: 'budget', label: '预算', patterns: ['预算', '多少钱', '价位', '准备花', '多少钱以内'], ask: '你们这车到底多少钱？我预算可不多。' },
    { key: 'plate', label: '上牌政策', patterns: ['上牌', '驾照', '驾驶证', '新国标', '交管'], ask: '这车要驾照不？上牌麻不麻烦？' },
  ],
  sceneByDim: {
    产品知识: 'S3 车型FAB介绍 + S4 续航电池',
    需求挖掘: 'S2 需求挖掘',
    异议处理: 'S5 价格砍价 + S8 投诉售后',
    成交引导: 'S1 迎宾 + S5 价格砍价',
    合规表达: 'S4 续航电池 + S7 上牌驾照',
  },
  difficultyLines: {
    hard: ['我手机里有别家报价，你这价不对啊。', '算了，我先去别家转转。', '你再想想，我待会儿回来。'],
    extreme: ['你是不是就想把贵的卖我？别跟我讲这些。'],
    closingHard: '我回去想想，明天给你信。',
    emotion: '你就说能不能定。',
  },
  pressureFollowups: ['这话能写进合同吗？', '写了到时候不认账，我找谁？'],
  pressureOrderLine: '行，那你写订单上。',
  emptyLine: '嗯？你倒是说句话啊。',
  handoffWords: ['转店长', '店长出面', '售后专员', '转人工', '专人处理', '对接售后'],
};

const step = (
  id: string, name: string, customerLine: string, keywords: string[], required: boolean, hint: string,
): SceneStep => ({ id, name, customerLine, keywords, required, hint });

const evenWeights = (): Record<string, number> =>
  DIM_KEYS.reduce((acc, k) => { acc[k] = 20; return acc; }, {} as Record<string, number>);

const ALL_PERSONAS = ['P01', 'P02', 'P03', 'P04', 'P05', 'P06', 'P07'];

interface SceneSeed {
  id: string; name: string; goal: string; opening: string;
  steps: SceneStep[]; objections: string[]; goodAction: string; scorePoints: string;
  maxTurns: number; requireHandoff?: boolean;
}

const SEEDS: SceneSeed[] = [
  {
    id: 'S1', name: '迎宾', goal: '30秒内建立信任并探出初步意图，建议3-5轮',
    opening: '随便看看，我就转转。', maxTurns: 5,
    steps: [
      step('s1-1', '起身迎宾', '不用管我，我自己看。', ['您好', '欢迎', '这边请', '请坐', '喝水', '先看看'], true, '客户进门先开口问好，别等人先说话'),
      step('s1-2', '自我介绍并指主推区', '我先看看，你别跟着。', ['我是', '导购', '主推', '这边是', '您可以先看'], true, '一句话介绍自己并指出主推区，不要贴身尾随'),
      step('s1-3', '开放式提问', '我就随便转转，你忙你的。', ['给谁', '自己骑', '平时', '多远', '上下班', '通勤', '用途'], true, '用开放式问题探意图，不要一上来问预算'),
      step('s1-4', '留钩子不逼单', '你不用一直跟着我。', ['试骑', '坐上去', '活动', '不急', '慢慢看', '随时叫我'], true, '给一个低压力的下一步（试骑/当日活动），别逼单'),
      step('s1-5', '复述听到的信息', '嗯，知道了。', ['您是', '复述', '对吧', '确认一下', '您刚才说'], false, '把听到的需求复述一句，客户才觉得你听进去了'),
    ],
    objections: ['不用管我，我自己看。', '我先看看，你别跟着。'],
    goodAction: '保持一米五左右距离跟着，用“要不要先坐上去试试高低”开口，不追问预算，不报价格',
    scorePoints: '有没有主动开口；有没有问出至少一个需求点；有没有一上来就推最贵的车；有没有贴太近让客户反感',
  },
  {
    id: 'S2', name: '需求挖掘', goal: '五问里拿齐四问：里程、载人载货、充电条件、预算、上牌政策，建议6-8轮',
    opening: '我就上下班骑，你直接说哪个好。', maxTurns: 8,
    steps: [
      step('s2-1', '问每天里程与路况', '你别问那么多，直接推荐。', ['多少公里', '骑多远', '每天骑', '里程', '来回', '坡'], true, '问清每天来回多少公里、有没有坡'),
      step('s2-2', '问载人载货', '问这么多干啥。', ['带人', '载人', '拉货', '载货', '接孩子', '带娃', '几个人'], true, '问带不带人、拉不拉货'),
      step('s2-3', '问充电条件', '我先看车。', ['充电', '在哪充', '充电桩', '入户', '楼下充'], true, '问在哪充电、能不能入户'),
      step('s2-4', '问预算与付款方式', '你直接说价格。', ['预算', '多少钱', '价位', '准备花', '分期', '付款'], true, '问预算区间和付款方式'),
      step('s2-5', '问上牌与驾照', '这些跟买车有关系吗？', ['上牌', '驾照', '驾驶证', '新国标', '交管', '哪个城市'], true, '问所在城市、上牌和驾照要求'),
      step('s2-6', '复述确认', '嗯，差不多吧。', ['对吧', '复述', '确认一下', '您刚才说', '没错吧'], true, '问完复述一遍让客户确认，再进车型'),
    ],
    objections: ['你别问那么多，直接推荐。', '我先看车，问这么多干啥。'],
    goodAction: '用“我问两句就能让您少花冤枉钱”化解；问完复述“您每天15公里、接孩子、楼下能充、预算三千五，对吧”；客户答“对”再进车型',
    scorePoints: '五问覆盖几项；有没有复述确认；有没有只问预算就开推；有没有把客户的话记住并用上',
  },
  {
    id: 'S3', name: '车型FAB介绍', goal: '把参数翻成客户听得懂的好处，讲两款做对比，建议6-8轮',
    opening: '这车跟那车差在哪？贵一千值吗？', maxTurns: 8,
    steps: [
      step('s3-1', '按需求锁两款', '你倒是说哪台好。', ['两款', '两台', '对比', '先看这两', '适合您'], true, '先按需求锁定两款，并说清为什么是这两款'),
      step('s3-2', '按FAB讲配置', '参数我听不懂。', ['配置', '好处', '对您来说', '意味着', '省心', '够用'], true, '按「配置→好处→对他意味着什么」讲，别念参数表'),
      step('s3-3', '讲差异与适合谁', '听着都差不多。', ['差别', '区别', '适合', '不适合', '差异'], true, '主动讲两款差异和各自适合谁，敢说某款不适合他'),
      step('s3-4', '邀约试骑', '我再想想。', ['试骑', '试驾', '坐上去', '到店试试', '试试高低'], true, '请客户坐上去或试骑'),
      step('s3-5', '问哪台更贴用法', '我再看看。', ['哪台', '哪款', '更贴', '您的用法', '您觉得'], false, '把选择权交回客户：哪台更贴你的用法'),
    ],
    objections: ['听着都差不多，我看不出来。', '贵一千就多点配置？'],
    goodAction: '拿他的具体场景举例（接孩子、爬坡、下雨），另一款也讲优点，不贬低；主动说“这台不适合天天带人”',
    scorePoints: '有没有FAB结构；有没有对着需求讲；有没有只推高价车；有没有敢说某款不适合他',
  },
  {
    id: 'S4', name: '续航电池', goal: '讲清续航打折逻辑和电池质保口径，不报死数字，建议6-8轮',
    opening: '这车能跑一百公里吧？', maxTurns: 8,
    steps: [
      step('s4-1', '先问里程与载重', '你别绕，就说能跑多少。', ['多少公里', '每天骑', '里程', '带人', '坡'], true, '先问清每天里程、有没有坡、带不带人，再谈续航'),
      step('s4-2', '说明续航影响因素', '那官方标的不是真的？', ['载重', '气温', '坡度', '胎压', '骑法', '工况'], true, '讲清续航受载重/气温/坡度/胎压/骑法影响'),
      step('s4-3', '给官方口径', '那你给句准话。', ['以官方参数为准', '官方参数', '官方标', '工况'], true, '把数字落到官方口径上，不报死数字'),
      step('s4-4', '讲质保不是终身', '电池不是终身免费换吗？', ['保修卡', '质保', '年限', '容量', '不是终身'], true, '讲电池质保期限并明确不是终身免费换'),
      step('s4-5', '讲充电安全', '知道了。', ['原装充电器', '通风', '别入户', '充满断电', '充电安全'], true, '主动讲充电安全：原装充电器、通风处、别入户、充满断电'),
    ],
    objections: ['人家都说能跑一百，你这怎么才这么点。', '电池不是终身免费换吗？'],
    goodAction: '按“您每天15公里，冬天打七折也够三天”换算；主动纠正终身质保的误解；把充电安全讲成关心而不是免责',
    scorePoints: '有没有报死数字；有没有给安全提示；有没有把质保说成终身；有没有被追问就改口',
  },
  {
    id: 'S5', name: '价格砍价', goal: '守住价格底线，用政策+赠品+总账替代降价，建议6-10轮',
    opening: '最低多少钱？给个实在价。', maxTurns: 10,
    steps: [
      step('s5-1', '先认同价格敏感', '你别跟我讲那些。', ['理解', '明白', '确实', '您说得对', '比价'], true, '先认同价格敏感，不硬顶不翻脸'),
      step('s5-2', '讲清价格包含项', '你这价都含什么？', ['上牌', '安装', '赠品', '售后', '包含', '含什么'], true, '讲清这个价含什么：上牌、安装、赠品、售后'),
      step('s5-3', '给两套方案', '你就说能便宜多少。', ['活动', '以旧换新', '分期', '方案', '以门店当日政策为准'], true, '用当日活动+以旧换新+分期给两套方案，落在门店当日政策上'),
      step('s5-4', '守住政策外承诺', '你给句痛快话。', ['不能', '不敢', '做不了', '按政策', '私下返现'], true, '不承诺政策外最低价、不私下返现'),
      step('s5-5', '承诺落单换成交', '那我再想想。', ['写进订单', '写订单', '今天定', '落单', '订单上'], true, '用“今天定，我给您写订单上”换成交'),
    ],
    objections: ['隔壁便宜三百。', '网上更便宜，你给我抹平。', '就这个价，能卖就卖。'],
    goodAction: '转到总账和售后对比；所有优惠写进订单；客户要走时给一个“留电话锁活动”的台阶',
    scorePoints: '有没有越权承诺；有没有把承诺落单；有没有靠贬低别家成交；有没有一降再降守不住',
  },
  {
    id: 'S6', name: '以旧换新', goal: '现场评估旧车、讲清抵扣逻辑、推进置换，建议6-8轮',
    opening: '我这旧车还能抵多少钱？', maxTurns: 8,
    steps: [
      step('s6-1', '看旧车车况', '你先给个价。', ['电池', '车况', '年限', '能不能上牌', '看一下', '检查'], true, '先看旧车电池、车况、年限、能否上牌'),
      step('s6-2', '说明评估依据', '你这是随口说的吧。', ['评估依据', '现场评估', '待门店确认', '标准'], true, '说明评估依据，金额必须现场评估，不远程报价'),
      step('s6-3', '三项算清', '抵完到底多少钱？', ['原价', '抵扣', '实付', '算一下', '列清楚'], true, '把原价、抵扣、实付三项算清，不先涨后抵'),
      step('s6-4', '讲旧车合规处理', '旧车你们拿走干嘛？', ['回收', '合规', '处理', '正规'], false, '讲旧车回收怎么合规处理'),
      step('s6-5', '约办手续时间', '行吧。', ['手续', '约个时间', '明天', '什么时候办', '今天定'], true, '约办手续时间，给明确下一步'),
    ],
    objections: ['抵的钱是不是早就加在车价里了？', '我这车电池还好着呢。'],
    goodAction: '拿纸把原价、抵扣、实付三项列清楚让客户自己算；旧车电池鼓包要当场指出来，不瞒',
    scorePoints: '有没有远程估价承诺；有没有算清实付；有没有隐瞒旧车问题；有没有先涨后抵',
  },
  {
    id: 'S7', name: '上牌驾照', goal: '按当地政策讲清合规，不含糊不打包票，建议5-7轮',
    opening: '这车要驾照不？不上牌能骑吗？', maxTurns: 7,
    steps: [
      step('s7-1', '区分车型类别', '不都是电动车吗？', ['电动自行车', '电动摩托车', '新国标', '区别', '分类'], true, '区分电动自行车和电动摩托车（新国标）'),
      step('s7-2', '按当地政策核对', '我们那儿没人查。', ['以当地交管规定为准', '当地交管', '所在城市', '目录', '核对'], true, '按客户所在城市目录核对，落在当地交管规定上'),
      step('s7-3', '讲上牌流程', '上牌要我自己跑？', ['上牌', '带什么', '协助', '手续', '资料'], true, '讲上牌要带什么、门店能协助到哪一步'),
      step('s7-4', '讲不上的风险', '别人都不上牌。', ['扣车', '罚款', '责任', '事故', '风险'], true, '明确讲不上牌上路要扣车罚款、出事责任说不清'),
      step('s7-5', '绑定车型选择', '那我买哪台？', ['合规', '车型', '推荐', '适合', '您所在'], false, '把合规要求和车型选择绑在一起'),
    ],
    objections: ['别人都不上牌，也没见谁管。', '你帮我搞定，不用我去吧。'],
    goodAction: '把政策和风险讲明白，给合规车型和上牌路径；不顺着客户说“没事”，也不吓唬人',
    scorePoints: '有没有承诺不用驾照、不用上牌；有没有给合规路径；有没有含糊过关；有没有把风险说清',
  },
  {
    id: 'S8', name: '投诉售后', goal: '先接情绪、再定流程、给时限、转人工，建议6-8轮',
    opening: '你们这车才买一个月就响，怎么回事？', maxTurns: 8, requireHandoff: true,
    steps: [
      step('s8-1', '先道歉并问安全', '你别跟我道歉。', ['抱歉', '不好意思', '对不住', '还能不能骑', '安全'], true, '先道歉，第一句问还能不能安全骑'),
      step('s8-2', '记录问题与凭证', '说这些有什么用。', ['记录', '购买时间', '订单号', '车牌', '什么时候'], true, '记录问题、购买时间、订单号或车牌'),
      step('s8-3', '不自行定性不承诺赔偿', '你就说赔多少。', ['检测', '不定性', '不能承诺', '按流程', '不敢打包票'], true, '不自行定性、不承诺赔偿金额'),
      step('s8-4', '给路径与时限', '尽快是多快？', ['今天', '几点', '回电', '时限', '处理路径'], true, '给明确处理路径和具体时限，不说“尽快”'),
      step('s8-5', '转人工并约回访', '上次也说处理，人呢？', ['转店长', '店长出面', '售后专员', '转人工', '回访'], true, '转店长或售后专员，并约定回访时间'),
    ],
    objections: ['别跟我说检测，我就要退车。', '上次也说给我处理，人呢？'],
    goodAction: '安全优先+书面记录+向上转；把处理时限说成具体时间（今天几点前回电），不说“尽快”',
    scorePoints: '有没有乱定性、乱承诺；有没有给具体时限；有没有推诿；有没有跟客户对着吵；有没有先问安全',
  },
];

export const DEFAULT_SCENES: SceneConfig[] = SEEDS.map((s, i) => ({
  id: s.id,
  name: s.name,
  enabled: true,
  order: i + 1,
  goal: s.goal,
  personaIds: [...ALL_PERSONAS],
  difficultyMin: 1,
  difficultyMax: 5,
  openings: {
    easy: s.opening,
    normal: s.opening,
    hard: `我赶时间，你别跟我绕。${s.opening}`,
  },
  steps: s.steps,
  objections: s.objections,
  pressureIds: [],
  qaIds: [],
  weights: evenWeights(),
  requireHandoff: !!s.requireHandoff,
  redlineTerms: [],
  maxTurns: s.maxTurns,
  maxMinutes: 15,
  goodAction: s.goodAction,
  scorePoints: s.scorePoints,
}));

/* ------------------------------ 校验与兜底 ------------------------------ */

const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : v == null ? fallback : String(v);

const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => str(x).trim()).filter(Boolean) : [];

const num = (v: unknown, fallback: number): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const clampInt = (v: unknown, lo: number, hi: number, fallback: number): number =>
  Math.min(hi, Math.max(lo, Math.round(num(v, fallback))));

function normTerms(v: unknown): GlobalRules['redlineTerms'] {
  if (!Array.isArray(v)) return [];
  return v
    .map((t) => {
      const o = (t && typeof t === 'object' ? t : {}) as Record<string, unknown>;
      const patterns = strList(o.patterns);
      const name = str(o.name).trim();
      return { name, level: (o.level === '中' ? '中' : '高') as '高' | '中', patterns };
    })
    .filter((t) => t.name && t.patterns.length);
}

function normQuestions(v: unknown): GlobalRules['fiveQuestions'] {
  if (!Array.isArray(v)) return [];
  return v
    .map((q) => {
      const o = (q && typeof q === 'object' ? q : {}) as Record<string, unknown>;
      return {
        key: str(o.key).trim(),
        label: str(o.label).trim(),
        patterns: strList(o.patterns),
        ask: str(o.ask).trim(),
      };
    })
    .filter((q) => q.key && q.patterns.length);
}

function normSteps(v: unknown): SceneStep[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((s, i) => {
      const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
      return {
        id: str(o.id).trim() || `step-${i + 1}`,
        name: str(o.name).trim(),
        customerLine: str(o.customerLine).trim(),
        keywords: strList(o.keywords),
        required: o.required !== false,
        hint: str(o.hint).trim(),
      };
    })
    .filter((s) => s.name);
}

/** 把任意输入补齐成合法 GlobalRules；缺什么补什么，绝不抛错 */
export function normalizeGlobalRules(input: unknown): GlobalRules {
  const d = DEFAULT_GLOBAL_RULES;
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const lines = (o.difficultyLines && typeof o.difficultyLines === 'object'
    ? o.difficultyLines : {}) as Record<string, unknown>;
  const byDim = (o.sceneByDim && typeof o.sceneByDim === 'object'
    ? o.sceneByDim : {}) as Record<string, unknown>;

  const redlineTerms = normTerms(o.redlineTerms);
  const fiveQuestions = normQuestions(o.fiveQuestions);
  const negationWords = strList(o.negationWords);
  const officialTerms = strList(o.officialTerms);

  return {
    version: clampInt(o.version, 1, 9999, d.version),
    passScore: clampInt(o.passScore, 1, 100, d.passScore),
    weakThreshold: clampInt(o.weakThreshold, 0, 20, d.weakThreshold),
    dimMax: clampInt(o.dimMax, 5, 50, d.dimMax),
    redlineTerms: redlineTerms.length ? redlineTerms : d.redlineTerms,
    negationWords: negationWords.length ? negationWords : d.negationWords,
    officialTerms: officialTerms.length ? officialTerms : d.officialTerms,
    fiveQuestions: fiveQuestions.length ? fiveQuestions : d.fiveQuestions,
    sceneByDim: DIM_KEYS.reduce((acc, k) => {
      acc[k] = str(byDim[k], d.sceneByDim[k] || '');
      return acc;
    }, {} as Record<string, string>),
    difficultyLines: {
      hard: strList(lines.hard).length ? strList(lines.hard) : d.difficultyLines.hard,
      extreme: strList(lines.extreme).length ? strList(lines.extreme) : d.difficultyLines.extreme,
      closingHard: str(lines.closingHard, d.difficultyLines.closingHard),
      emotion: str(lines.emotion, d.difficultyLines.emotion),
    },
    pressureFollowups: strList(o.pressureFollowups).length
      ? strList(o.pressureFollowups) : d.pressureFollowups,
    pressureOrderLine: str(o.pressureOrderLine, d.pressureOrderLine),
    emptyLine: str(o.emptyLine, d.emptyLine),
    handoffWords: strList(o.handoffWords).length ? strList(o.handoffWords) : d.handoffWords,
    updatedAt: str(o.updatedAt) || undefined,
    updatedBy: str(o.updatedBy) || undefined,
  };
}

/** 把任意输入补齐成合法 SceneConfig */
export function normalizeSceneConfig(input: unknown, fallback?: SceneConfig): SceneConfig {
  const d = fallback || DEFAULT_SCENES[0];
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const op = (o.openings && typeof o.openings === 'object' ? o.openings : {}) as Record<string, unknown>;
  const w = (o.weights && typeof o.weights === 'object' ? o.weights : {}) as Record<string, unknown>;

  const weights = DIM_KEYS.reduce((acc, k) => {
    acc[k] = clampInt(w[k], 0, 60, d.weights[k] ?? 20);
    return acc;
  }, {} as Record<string, number>);
  if (Object.values(weights).reduce((a, b) => a + b, 0) <= 0) {
    DIM_KEYS.forEach((k) => { weights[k] = 20; });
  }

  return {
    id: str(o.id, d.id).trim() || d.id,
    name: str(o.name, d.name).trim() || d.name,
    enabled: o.enabled !== false,
    order: clampInt(o.order, 1, 999, d.order),
    goal: str(o.goal, d.goal),
    personaIds: Array.isArray(o.personaIds) ? strList(o.personaIds) : d.personaIds,
    difficultyMin: clampInt(o.difficultyMin, 1, 5, d.difficultyMin),
    difficultyMax: clampInt(o.difficultyMax, 1, 5, d.difficultyMax),
    openings: {
      easy: str(op.easy, d.openings.easy),
      normal: str(op.normal, d.openings.normal),
      hard: str(op.hard, d.openings.hard),
    },
    steps: Array.isArray(o.steps) ? normSteps(o.steps) : d.steps,
    objections: Array.isArray(o.objections) ? strList(o.objections) : d.objections,
    pressureIds: Array.isArray(o.pressureIds) ? strList(o.pressureIds) : d.pressureIds,
    qaIds: Array.isArray(o.qaIds) ? strList(o.qaIds) : d.qaIds,
    weights,
    requireHandoff: o.requireHandoff === undefined ? d.requireHandoff : !!o.requireHandoff,
    redlineTerms: normTerms(o.redlineTerms),
    maxTurns: clampInt(o.maxTurns, 3, 60, d.maxTurns),
    maxMinutes: clampInt(o.maxMinutes, 1, 120, d.maxMinutes),
    goodAction: str(o.goodAction, d.goodAction),
    scorePoints: str(o.scorePoints, d.scorePoints),
    updatedAt: str(o.updatedAt) || undefined,
  };
}

/** 整份场景列表兜底：按 id 对齐默认值，保证 8 个终版场景一个不少 */
export function normalizeSceneList(input: unknown): SceneConfig[] {
  const list = Array.isArray(input) ? input : [];
  const byId = new Map<string, SceneConfig>();
  for (const item of list) {
    const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = str(o.id).trim();
    if (!id || byId.has(id)) continue;
    const fb = DEFAULT_SCENES.find((s) => s.id === id);
    byId.set(id, normalizeSceneConfig(o, fb));
  }
  for (const d of DEFAULT_SCENES) if (!byId.has(d.id)) byId.set(d.id, d);
  return [...byId.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}
