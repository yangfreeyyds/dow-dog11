/**
 * 对话服务（服务端专用）
 *  - passthrough：直接透传 OpenAI 兼容 messages（管理后台演示模式用）
 *  - rewrite：把本地规则引擎给出的「顾客台词脚本」用人设口吻改写（导购端实时对话用），
 *    改写失败或不合规时原样回退脚本台词 —— 教学口径永远由本地规则兜底。
 */
import { CHAT_MODEL } from './voice';

const BASE = (process.env.YADEA_API_BASE || 'https://token.yadea.com.cn/v1').replace(/\/+$/, '');
const KEY = process.env.YADEA_API_KEY || '';

export interface ChatMsg { role: 'system' | 'user' | 'assistant'; content: string }

export function chatConfigured() { return !!KEY; }

export async function chatCompletion(
  messages: ChatMsg[],
  opts: { model?: string; temperature?: number; maxTokens?: number; timeoutMs?: number } = {},
): Promise<{ text: string; model: string; ms: number }> {
  if (!KEY) throw new Error('服务端未配置 YADEA_API_KEY，无法调用对话模型');
  const model = opts.model || CHAT_MODEL;
  const t0 = Date.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 160,
    }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 12000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`对话模型失败（HTTP ${res.status}）：${raw.slice(0, 200)}`);
  let text = '';
  try { text = String(JSON.parse(raw)?.choices?.[0]?.message?.content ?? ''); } catch { text = ''; }
  return { text: text.trim(), model, ms: Date.now() - t0 };
}

export interface RewritePayload {
  persona?: {
    id?: string; name?: string; identity?: string; budget?: string; need?: string;
    personality?: string; emotion?: string; objection?: string; background?: string;
  };
  scene?: { id?: string; name?: string; goal?: string };
  difficulty?: number;
  kind?: string;
  directive: string;
  guideText?: string;
  history?: { role: string; text: string }[];
}

const KIND_LABEL: Record<string, string> = {
  open: '开场第一句',
  question: '反问一个需求信息',
  objection: '提出异议',
  pressure: '用诱导话术给导购挖坑（红线压力测试）',
  followup: '追问上一句（导购没改口就追）',
  normal: '常规回应',
};

/** 清洗模型输出：去引号/角色前缀/旁白，超长截断；不合规返回空串以便回退 */
function cleanReply(raw: string, directive: string): string {
  let t = String(raw || '').trim();
  t = t.replace(/^["'「『]+/, '').replace(/["'」』]+$/, '');
  t = t.replace(/^(顾客|客户|买家|我)\s*[：:]\s*/, '');
  t = t.replace(/[（(][^）)]*[）)]/g, '').trim();          // 去掉（有点不耐烦）这类旁白
  t = t.split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
  if (!t) return '';
  if (t.length > 60) t = t.slice(0, 58) + '…';
  // 出戏/教学化内容一律不用
  if (/(导购|作为AI|我是模型|评分|提示词|系统)/.test(t)) return '';
  // 不能把脚本台词的核心意思改掉：至少与脚本有 2 个连续字重合，否则视为跑题
  const core = directive.replace(/[，。？！、,.?!\s]/g, '');
  const out = t.replace(/[，。？！、,.?!\s]/g, '');
  let overlap = 0;
  for (let i = 0; i + 2 <= core.length; i++) {
    if (out.includes(core.slice(i, i + 2))) { overlap++; if (overlap >= 2) break; }
  }
  return overlap >= 2 || core.length < 4 ? t : '';
}

export async function rewriteCustomerLine(p: RewritePayload): Promise<{ reply: string; source: 'llm' | 'local'; ms: number }> {
  const directive = String(p.directive || '').trim();
  if (!directive) throw new Error('缺少本轮脚本台词');
  const t0 = Date.now();
  if (!KEY) return { reply: directive, source: 'local', ms: 0 };

  const per = p.persona || {};
  const sc = p.scene || {};
  const system = [
    '你在扮演一位到电动车门店的顾客，正在和导购面对面说话。',
    `【你的人设】${per.name || '顾客'}｜${per.identity || ''}｜预算：${per.budget || '未提'}｜核心需求：${per.need || ''}｜性格：${per.personality || ''}｜情绪：${per.emotion || ''}｜典型异议：${per.objection || ''}`,
    `【当前场景】${sc.name || ''}｜目标：${sc.goal || ''}`,
    `【难度】${p.difficulty || 3}/5（越高越挑剔、越容易不耐烦）`,
    '【硬规则】',
    '1. 只输出顾客要说的台词本身，不要加引号、括号、旁白、角色名、解释。',
    '2. 每次 1–2 句大白话，不超过 45 个字。',
    '3. 必须保留「本轮脚本意图」的核心意思和诱导点，不要换话题、不要替导购说话。',
    '4. 不主动交代里程/载人/充电/预算/上牌，被问到才说。',
    '5. 不报任何车型参数、价格、续航、质保数字；必须提到时只说「以官方参数为准」「以门店当日政策为准」「以保修卡条款为准」「以当地交管规定为准」。',
    '6. 不出戏、不点评、不教学。',
  ].join('\n');

  const history = (p.history || []).slice(-6)
    .map((h) => `${h.role === 'guide' ? '导购' : '顾客'}：${h.text}`).join('\n');
  const user = [
    history ? `最近对话：\n${history}` : '',
    p.guideText ? `导购刚刚说：${p.guideText}` : '',
    `本轮脚本意图（${KIND_LABEL[p.kind || 'normal'] || '常规回应'}）：${directive}`,
    '请用你的人设口吻把这句台词说出来，只输出台词。',
  ].filter(Boolean).join('\n\n');

  try {
    const r = await chatCompletion(
      [{ role: 'system', content: system }, { role: 'user', content: user }],
      { temperature: 0.8, maxTokens: 120, timeoutMs: 9000 },
    );
    const cleaned = cleanReply(r.text, directive);
    if (!cleaned) return { reply: directive, source: 'local', ms: Date.now() - t0 };
    return { reply: cleaned, source: 'llm', ms: r.ms };
  } catch {
    return { reply: directive, source: 'local', ms: Date.now() - t0 };
  }
}
