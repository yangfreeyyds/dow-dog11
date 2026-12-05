/**
 * 导购端共享状态（模块级 reactive，tabBar 切页不丢）
 *
 * 在线时走服务端会话（/api/session/*）：与实时语音共用同一套引擎、同一份云端配置，
 * 因此文本训练与语音训练的口径、红线、评分完全一致。
 * 断网时回退本地引擎（随包终版数据），保证没网也能练。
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
import { QA, SCENES } from './utils/data';
import { toMobileReport } from './utils/report-map';
import type { SceneLite } from './utils/config-types';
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
  scenes: [] as SceneLite[],
  scenesText: '场景配置：正在检测…',
  /** 服务端会话 ID；为空表示当前走本地引擎 */
  serverSessionId: '',
  serverMode: false,
  health: null as HealthInfo | null,
  records: [] as ApiRecord[],
  recordsSource: '—',
  pendingCount: getPending().length,
  syncMsg: '数据来自统一接口，电脑管理后台可查看',
});

export const profileReady = () => !!(state.profile.guideName && state.profile.storeName);

/**
 * 云端知识库尚未下发 QA 表时，用随包终版数据兜底。
 * 字段名与云端 qa 表头保持一致，异议轮次取「客户问题」的逻辑无需分支。
 */
function withFallbackQa(map: Record<string, Record<string, string>[]>): Record<string, Record<string, string>[]> {
  if (Array.isArray(map.qa) && map.qa.length) return map;
  return {
    ...map,
    qa: QA.map((q) => ({
      分类: q.category,
      客户问题: q.question,
      相似问法: q.similar.join(';'),
      '标准答案（示例模板，需用门店真实资料替换）': q.answer,
      '备注/红线': q.note,
    })),
  };
}

/** 接口不可达时，用随包终版场景顶替配置（环节与权重留空，由本地简化引擎按老口径走） */
export function localScenes(): SceneLite[] {
  return SCENES.map((s, i) => ({
    id: s.id,
    name: s.name,
    enabled: true,
    order: i + 1,
    goal: s.goal,
    personaIds: [],
    difficultyMin: 1,
    difficultyMax: 5,
    openings: { easy: s.firstLine, normal: s.firstLine, hard: `我赶时间，你别跟我绕。${s.firstLine}` },
    steps: [],
    objections: (s.objections || '').split('/').map((x) => x.trim()).filter(Boolean),
    maxTurns: 25,
    requireHandoff: s.id === 'S8',
  }));
}

/* ------------------------------ 初始化 ------------------------------ */
export function bootstrap(): void {
  void api.health().then((h) => { state.health = h; }).catch((e: unknown) => {
    state.syncMsg = `后端接口未连通：${e instanceof Error ? e.message : String(e)}`;
  });
  void api.getKnowledge().then((r) => {
    state.knowledge = withFallbackQa(r.map || {});
    state.knowledgeText = r.tables ? `知识库：已同步 ${r.tables} 张云端表` : '知识库：使用随包终版数据';
  }).catch(() => {
    state.knowledge = withFallbackQa({});
    state.knowledgeText = '知识库：使用随包终版数据（接口未连通）';
  });
  void api.getSceneConfigs().then((r) => {
    const list = (r.scenes || []).filter((s) => s.enabled !== false);
    state.scenes = list.length ? list : localScenes();
    state.scenesText = list.length
      ? `场景配置：已同步后台配置（${list.length} 个场景）`
      : '场景配置：使用随包终版数据';
  }).catch(() => {
    state.scenes = localScenes();
    state.scenesText = '场景配置：使用随包终版数据（接口未连通）';
  });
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
export async function openSession(sel: Selection): Promise<void> {
  const s = createSession(sel.personaId, sel.sceneId, sel.difficulty);
  state.selection = sel;
  state.session = s;
  state.report = null;
  state.syncText = '成绩同步状态：—';
  state.thinking = false;
  state.serverSessionId = '';
  state.serverMode = false;

  let first = '';
  try {
    const r = await api.sessionStart({
      personaId: sel.personaId, sceneId: sel.sceneId, difficulty: sel.difficulty,
    });
    state.serverSessionId = r.sessionId;
    state.serverMode = true;
    first = r.firstLine;
  } catch {
    // 接口不可达：本地引擎兜底
    first = customerTurn(s, '').text;
  }

  state.messages = [{ idx: 0, role: 'customer', who: `${s.persona.name}（顾客）`, text: first }];
  void say(first);   // 开场白也播报（由「开始训练」点击触发，满足自动播放策略）
}

export function restart(): void {
  if (state.selection) void openSession(state.selection);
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

/** 导购说一句话 → 顾客回应（服务端引擎优先，本地兜底）→ 语音播报 */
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
    s.guideTexts.push(clean);

    // 在线：服务端引擎（同一份云端配置、同一套评分口径）
    if (state.serverMode && state.serverSessionId) {
      try {
        const r = await api.sessionTurn({
          sessionId: state.serverSessionId,
          guideText: clean,
          personaId: s.persona.id,
          sceneId: s.scene.id,
          difficulty: s.difficulty,
        });
        if (r.reply) { reply = r.reply; via2 = r.source === 'llm' ? 'llm' : 'local'; }
      } catch {
        state.serverMode = false;   // 会话失效或断网：后续走本地引擎
      }
    }

    // 离线兜底：本地脚本 + 服务端改写
    if (!reply) {
      const res = customerTurn(s, clean);
      reply = res.text;

      // 电脑后台导入的导购 QA 下发后，异议轮次直接问该表的「客户问题」
      const qaRows = state.knowledge.qa || [];
      if (res.kind === 'objection' && qaRows.length) {
        const q = qaRows[(s.objectionCursor - 1 + qaRows.length) % qaRows.length];
        const extra = q && (q.question || q['客户问题'] || '');
        if (extra) reply = String(extra);
      }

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
    }

    state.messages.push({
      idx: state.messages.length, role: 'customer',
      who: `${s.persona.name}（顾客）`, text: reply, via: via2,
    });
  } finally {
    state.thinking = false;   // 回复已出就不再显示「正在想…」，播报不算等待
  }
  await say(reply);
}

/** 结束训练 → 服务端评分优先，本地兜底 → 写入统一接口 */
export async function finishSession(): Promise<void> {
  const s = state.session;
  if (!s) return;
  stopSpeak();

  if (state.serverMode && state.serverSessionId) {
    state.syncText = '正在评分并写入共享数据层…';
    try {
      const r = await api.sessionFinish({
        sessionId: state.serverSessionId,
        guideName: state.profile.guideName,
        storeName: state.profile.storeName,
      });
      state.report = toMobileReport(r.report, {
        personaId: s.persona.id, personaName: s.persona.name,
        sceneId: s.scene.id, sceneName: s.scene.name,
        difficulty: s.difficulty, turns: s.guideTexts.length,
      });
      state.serverSessionId = '';
      state.serverMode = false;
      state.syncText = r.synced
        ? '✓ 成绩已写入共享云数据库，电脑管理后台可查看'
        : '✓ 成绩已写入本地持久层，云端恢复后自动回补';
      loadRecords();
      return;
    } catch {
      // 服务端评分失败：退回本地评分，保证学员能看到报告
    }
  }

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
