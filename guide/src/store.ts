/**
 * 导购端共享状态（模块级 reactive，tabBar 切页不丢）
 * 业务口径全部沿用终版：本地规则引擎出脚本台词 → 服务端 LLM 改写成人设口吻 → 失败回退脚本。
 */
import { reactive } from 'vue';
import { api, type ApiRecord, type HealthInfo } from './utils/api';
import { createSession, customerTurn, scoreSession, type MobileSession, type MobileReport } from './utils/engine';
import {
  getProfile, saveProfile as persistProfile, getPending, setPending,
  getCache, cacheRecord, addPending, reportToApi, getVoicePrefs, saveVoicePrefs,
  type Profile, type VoicePrefs,
} from './utils/storage';
import { speak, stopSpeak } from './utils/voice';
import type { Msg, Selection } from './utils/types';

export const state = reactive({
  selection: null as Selection | null,
  session: null as MobileSession | null,
  messages: [] as Msg[],
  report: null as MobileReport | null,
  syncText: '成绩同步状态：—',
  thinking: false,
  speaking: false,

  profile: getProfile(),
  voice: getVoicePrefs(),
  knowledge: {} as Record<string, Record<string, string>[]>,
  knowledgeText: '知识库：正在检测…',
  health: null as HealthInfo | null,
  records: [] as ApiRecord[],
  recordsSource: '—',
  pendingCount: getPending().length,
  syncMsg: '数据来自统一接口，电脑管理后台可查看',
});

export const profileReady = () => !!(state.profile.guideName && state.profile.storeName);

/* ------------------------------ 初始化 ------------------------------ */
export function bootstrap(): void {
  void api.health().then((h) => { state.health = h; }).catch((e: unknown) => {
    state.syncMsg = `后端接口未连通：${e instanceof Error ? e.message : String(e)}`;
  });
  void api.getKnowledge().then((r) => {
    state.knowledge = r.map;
    state.knowledgeText = r.tables ? `知识库：已同步 ${r.tables} 张云端表` : '知识库：使用随包终版数据';
  }).catch(() => { state.knowledgeText = '知识库：使用随包终版数据（接口未连通）'; });
  loadRecords();
}

export function loadRecords(): void {
  void api.listRecords({ limit: 100 }).then((r) => {
    state.records = r.rows;
    state.recordsSource = r.source === 'cloud' ? '共享云端' : '本地持久层';
  }).catch((e: unknown) => {
    state.records = getCache();
    state.recordsSource = '本机缓存';
    state.syncMsg = `接口不可达，显示本机缓存：${e instanceof Error ? e.message : String(e)}`;
  });
}

/* ------------------------------ 会话 ------------------------------ */
export function openSession(sel: Selection): void {
  const s = createSession(sel.personaId, sel.sceneId, sel.difficulty);
  const first = customerTurn(s, '');
  state.selection = sel;
  state.session = s;
  state.messages = [{ idx: 0, role: 'customer', who: `${s.persona.name}（顾客）`, text: first.text }];
  state.report = null;
  state.syncText = '成绩同步状态：—';
  state.thinking = false;
  void say(first.text);   // 开场白也播报（由「开始训练」点击触发，满足自动播放策略）
}

export function restart(): void {
  if (state.selection) openSession(state.selection);
}

async function say(text: string): Promise<void> {
  if (!state.voice.autoSpeak || !text) return;
  state.speaking = true;
  try {
    await speak(text, { voice: state.voice.voice, rate: state.voice.rate });
  } catch { /* 播报失败不影响对话 */ } finally {
    state.speaking = false;
  }
}

/** 导购说一句话 → 顾客回应（本地脚本 + 服务端改写 + 语音播报） */
export async function sendGuideText(text: string, via?: 'asr'): Promise<void> {
  const s = state.session;
  const clean = text.trim();
  if (!s || !clean || state.thinking) return;

  state.messages.push({ idx: state.messages.length, role: 'guide', who: '我（导购）', text: clean, via });
  if (clean === '结束训练') {
    s.guideTexts.push(clean);
    await finishSession();
    return;
  }

  state.thinking = true;
  let reply = '';
  let via2: 'llm' | 'local' = 'local';
  try {
    const res = customerTurn(s, clean);
    reply = res.text;

    // 电脑后台导入的导购 QA 下发后，异议轮次直接问该表的「客户问题」
    const qaRows = state.knowledge.qa || [];
    if (res.kind === 'objection' && qaRows.length) {
      const q = qaRows[(s.objectionCursor - 1 + qaRows.length) % qaRows.length];
      const extra = q && (q.question || q['客户问题'] || '');
      if (extra) reply = String(extra);
    }

    // 服务端把人设口吻改写一遍；失败或不合规时原样用脚本台词
    try {
      const r = await api.chat({
        directive: reply,
        kind: res.kind,
        difficulty: s.difficulty,
        guideText: clean,
        persona: {
          id: s.persona.id, name: s.persona.name, identity: s.persona.identity,
          budget: s.persona.budget, need: s.persona.need, personality: s.persona.personality,
          emotion: s.persona.emotion, objection: s.persona.objection,
        },
        scene: { id: s.scene.id, name: s.scene.name, goal: s.scene.goal },
        history: state.messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
      });
      if (r.reply) { reply = r.reply; via2 = r.source === 'llm' ? 'llm' : 'local'; }
    } catch { /* 保持脚本台词 */ }

    state.messages.push({
      idx: state.messages.length, role: 'customer',
      who: `${s.persona.name}（顾客）`, text: reply, via: via2,
    });
  } finally {
    state.thinking = false;   // 回复已出就不再显示「正在想…」，播报不算等待
  }
  await say(reply);
}

/** 结束训练 → 本地确定性评分 → 写入统一接口 */
export async function finishSession(): Promise<void> {
  const s = state.session;
  if (!s) return;
  stopSpeak();
  const r = scoreSession(s);
  state.report = r;
  state.syncText = '正在写入共享数据层…';
  const payload = reportToApi(r, state.profile);
  try {
    const res = await api.createRecord(payload);
    cacheRecord(res.record);
    state.syncText = res.synced
      ? '✓ 成绩已写入共享云数据库，电脑管理后台可查看'
      : '✓ 成绩已写入本地持久层，云端恢复后自动回补';
    loadRecords();
  } catch (e) {
    addPending(payload);
    state.pendingCount = getPending().length;
    state.syncText = `⚠ 接口未连通，已暂存本机，可在「我的」重试同步（${e instanceof Error ? e.message : String(e)}）`;
  }
}

export function retrySync(): void {
  const list = getPending();
  const left: typeof list = [];
  void (async () => {
    for (const rec of list) {
      try { await api.createRecord(rec); } catch { left.push(rec); }
    }
    setPending(left);
    state.pendingCount = left.length;
    state.syncMsg = left.length ? `还剩 ${left.length} 条未同步` : '全部已同步到共享数据层';
    loadRecords();
  })();
}

export function saveProfile(p: Profile): void {
  persistProfile(p);
  state.profile = p;
}

export function saveVoice(p: VoicePrefs): void {
  saveVoicePrefs(p);
  state.voice = p;
}
