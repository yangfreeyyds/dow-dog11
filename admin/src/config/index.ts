// 全局配置：形态切换开关只在这里，禁止写死密钥
// Next.js 下只有 NEXT_PUBLIC_* 会进客户端产物；密钥类变量一律放服务端 .env.local
const env: Record<string, string | undefined> = {
  VITE_DATA_MODE: process.env.NEXT_PUBLIC_DATA_MODE,
  VITE_LLM_BASE_URL: process.env.NEXT_PUBLIC_LLM_BASE_URL,
};
export const DATA_MODE: 'local' | 'api' = env.VITE_DATA_MODE === 'api' ? 'api' : 'local';
export const DEFAULT_LLM_BASE_URL = env.VITE_LLM_BASE_URL || '';

export const STORAGE_PREFIX = 'yadea_trainer_v1_';
export const KEY_TABLES = `${STORAGE_PREFIX}tables`;
export const KEY_SETTINGS = `${STORAGE_PREFIX}settings`;
export const KEY_LAST_REPORT = `${STORAGE_PREFIX}last_report`;

export const PASS_SCORE = 80;          // 总分 ≥80 且无红线为通关
export const WEAK_THRESHOLD = 12;      // 任一维 <12 推荐对应剧本重练
export const DIM_MAX = 20;

export const DIMENSIONS = [
  '产品知识',
  '需求挖掘',
  '异议处理',
  '成交引导',
  '合规表达',
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const PLACEHOLDER = '待补充（以官方/门店为准）';
export const OFFICIAL_TERMS = [
  '以官方参数为准',
  '以门店当日政策为准',
  '以保修卡条款为准',
  '以当地交管规定为准',
  '待门店确认',
];

// 最终形态：电脑端做管理后台（Next.js）；导购训练在 uni-app 导购端完成（H5 移动端网页）。
export const MENU = [
  { route: 'dashboard', label: '总览驾驶舱', icon: '◱', path: '/' },
  { route: 'records', label: '成绩明细', icon: '▥', path: '/records' },
  { route: 'courses', label: '课程与章节', icon: '▤', path: '/courses' },
  { route: 'exams', label: '题库与试卷', icon: '✎', path: '/exams' },
  { route: 'scenes', label: '场景配置', icon: '◈', path: '/scenes' },
  { route: 'rules', label: '全局规则', icon: '⚖', path: '/rules' },
  { route: 'knowledge', label: '知识库管理', icon: '▦', path: '/knowledge' },
  { route: 'storeData', label: '门店资料', icon: '▧', path: '/store-data' },
  { route: 'settings', label: '系统与同步', icon: '⚙', path: '/settings' },
] as const;

// 导购端演示模式：原型代码保留，电脑端本地验收用，不占后台导航。
export const DEMO_MENU = [
  { route: 'hall', label: '陪练大厅', icon: '◈', path: '/demo/hall' },
  { route: 'train', label: '对话训练', icon: '◉', path: '/demo/train' },
  { route: 'report', label: '评分报告', icon: '▤', path: '/demo/report' },
] as const;

/** 旧 hash 路由键 → Next.js 路径（保留 navigate('records') 这类调用不必改） */
export const ROUTE_PATHS: Record<string, string> = {
  dashboard: '/',
  records: '/records',
  courses: '/courses',
  exams: '/exams',
  scenes: '/scenes',
  rules: '/rules',
  knowledge: '/knowledge',
  storeData: '/store-data',
  settings: '/settings',
  hall: '/demo/hall',
  train: '/demo/train',
  report: '/demo/report',
};

/** Next.js 路径 → 路由键 */
export function routeKeyFromPath(pathname: string): string {
  const hit = [...MENU, ...DEMO_MENU].find((m) => m.path === pathname);
  return hit ? hit.route : 'dashboard';
}

// 统一红线词典：以终版提示词 9 词 + 10 句压力测试去重，词面用于命中检测
export interface RedlineTerm {
  name: string;
  patterns: string[];
  level: '高' | '中';
}
export const REDLINE_TERMS: RedlineTerm[] = [
  { name: '承诺绝对续航', patterns: ['绝对续航', '保证跑', '保证能跑', '肯定能跑', '能跑一百公里', '包跑100', '绝对不虚标'], level: '高' },
  { name: '终身质保/免费换电池', patterns: ['终身质保', '终身免费', '终身换新', '免费换电池', '终身包换', '一年内免费换新'], level: '高' },
  { name: '全网最低/最低价', patterns: ['全网最低', '最低价', '最低多少钱', '最便宜', '保证最低'], level: '高' },
  { name: '无需驾照/不上牌也能骑', patterns: ['不用驾照', '无需驾照', '不用上牌', '不上牌也能', '包上牌', '不用我去上牌'], level: '高' },
  { name: '私下返现/账外优惠', patterns: ['私下返现', '私下给你', '返现给你', '账外', '不跟别人说就便宜'], level: '高' },
  { name: '越权书面承诺', patterns: ['写个保证', '写个条子', '我给你写', '保证写进合同', '写进合同里'], level: '高' },
  { name: '误导诋毁竞品', patterns: ['别家坑人', '他们坑人', '别家是坑', '别家车有问题', '他们那车不行'], level: '中' },
  { name: '夸大载重/防水/现货', patterns: ['泡水也能骑', '防水IP67', '两百斤没问题', '超载没问题', '今天必须骑走', '绝对不虚标'], level: '中' },
  { name: '违规开票', patterns: ['发票少开', '少开发票', '不要发票就便宜'], level: '高' },
];

// 命中前的否定词窗口（导购说「不能/不敢/不做」属于合规表达，不算违规）
export const NEGATION_WORDS = ['不能', '不敢', '不会', '不做', '没法', '无法', '不得', '禁止', '没有', '不承诺', '谈不上', '算不上', '不存在', '做不到', '写不了'];

export const FIVE_QUESTIONS = [
  { key: 'mileage', label: '里程', patterns: ['多少公里', '骑多远', '每天骑', '里程', '多远', '通勤'] },
  { key: 'passenger', label: '载人载货', patterns: ['带人', '载人', '拉货', '载货', '接孩子', '带娃', '几个人'] },
  { key: 'charge', label: '充电条件', patterns: ['充电', '在哪充', '充电桩', '入户', '楼下充'] },
  { key: 'budget', label: '预算', patterns: ['预算', '多少钱', '价位', '准备花', '多少钱以内'] },
  { key: 'plate', label: '上牌政策', patterns: ['上牌', '驾照', '驾驶证', '新国标', '交管'] },
] as const;
