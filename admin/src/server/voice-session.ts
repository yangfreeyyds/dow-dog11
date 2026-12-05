/**
 * 实时语音会话（服务端专用）
 *
 * 语音 agent 只负责「听 / 说 / 打断」，顾客说什么由这里决定：
 *   确定性规则引擎（mock/customerEngine）出脚本台词 → LLM 改写成人设口吻 → 校验失败回退脚本。
 * 评分与红线判定同样走本地确定性引擎（mock/scoreEngine），教学口径不依赖大模型。
 *
 * 会话状态放内存（原型阶段单实例即可）；agent 重启后可用 personaId/sceneId 重建。
 */
import { SCHEMAS } from '@/data/schema';
import { SEED_CSV, EXTRA_ROWS, SEED_STATUS } from '@/data/seed';
import { rowsFromCSV } from '@/storage/csv';
import { createSession, nextCustomerReply, openingLine } from '@/mock/customerEngine';
import { scoreSession } from '@/mock/scoreEngine';
import type { Row, SessionState, Report } from '@/types';
import type { GlobalRules, SceneConfig } from '@/types/config';
import { readKnowledge } from './repo';
import { rewriteCustomerLine } from './llm';
import { loadRuntimeConfig, findSceneConfig } from './config';

export interface VoiceSession {
  id: string;
  state: SessionState;
  persona: Row;
  scene: Row;
  pressures: Row[];
  qa: Row[];
  difficulty: number;
  rules: GlobalRules;
  sceneConfig?: SceneConfig;
  history: { role: 'guide' | 'customer'; text: string }[];
  createdAt: number;
}

const SESSIONS = new Map<string, VoiceSession>();
const TTL_MS = 2 * 60 * 60 * 1000;

function sweep() {
  const now = Date.now();
  for (const [id, s] of SESSIONS) if (now - s.createdAt > TTL_MS) SESSIONS.delete(id);
}

const norm = (s: string) => String(s || '').trim().toLowerCase().replace(/\s+/g, '');

/** 云端/导入的中文表头行 → 引擎用的英文 key 行 */
function normalizeRows(tableId: string, raw: unknown[]): Row[] {
  const schema = SCHEMAS.find((s) => s.id === tableId);
  if (!schema || !Array.isArray(raw)) return [];
  return raw.map((item) => {
    const src = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const out: Row = {};
    for (const [k, v] of Object.entries(src)) {
      const col = schema.columns.find(
        (c) => norm(c.label) === norm(k)
          || norm(c.key) === norm(k)
          || (c.aliases || []).some((a) => norm(a) === norm(k)),
      );
      out[col ? col.key : k] = String(v ?? '');
    }
    for (const col of schema.columns) if (!(col.key in out)) out[col.key] = '';
    return out;
  });
}

function seedRows(tableId: string): Row[] {
  const schema = SCHEMAS.find((s) => s.id === tableId);
  if (!schema) return [];
  const csv = SEED_CSV[tableId];
  const base = csv ? rowsFromCSV(csv, schema, SEED_STATUS[tableId] || '').rows : [];
  return [...base, ...((EXTRA_ROWS[tableId] as Row[] | undefined) || [])];
}

/** 知识表：云端优先，缺失或为空时回退随包终版数据 */
export async function tableRows(tableId: string): Promise<Row[]> {
  try {
    const { map } = await readKnowledge();
    const fromCloud = normalizeRows(tableId, map[tableId] as unknown[]);
    if (fromCloud.length) return fromCloud;
  } catch { /* 落到随包数据 */ }
  return seedRows(tableId);
}

const PERSONA_ALIAS: Record<string, string> = {
  C01: 'P01', C02: 'P02', C03: 'P04', C04: 'P03', C05: 'P05', C06: 'P06',
};

export async function createVoiceSession(
  personaId: string,
  sceneId: string,
  difficulty: number,
): Promise<VoiceSession> {
  sweep();
  const [personas, scenes, pressures, qa, cfg] = await Promise.all([
    tableRows('personas'), tableRows('scenes'), tableRows('pressures'), tableRows('qa'),
    loadRuntimeConfig(),
  ]);
  const pid = PERSONA_ALIAS[personaId] || personaId || 'P01';
  const persona = personas.find((p) => p.id === pid) || personas[0] || { id: 'P01', name: '王哥' };
  const scene = scenes.find((s) => s.id === sceneId) || scenes[0] || { id: 'S1', name: '迎宾', opening: '随便看看，我就转转。' };
  const sceneConfig = findSceneConfig(cfg.scenes, String(scene.id));
  const diff = Math.min(5, Math.max(1, Number(difficulty) || 3));

  const id = `VS-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.toUpperCase();
  const session: VoiceSession = {
    id,
    state: createSession(persona, scene, diff),
    persona,
    scene,
    pressures,
    qa,
    difficulty: diff,
    rules: cfg.rules,
    sceneConfig,
    history: [],
    createdAt: Date.now(),
  };
  SESSIONS.set(id, session);
  return session;
}

export function getVoiceSession(id: string): VoiceSession | undefined {
  return SESSIONS.get(id);
}

export function firstLine(s: VoiceSession): string {
  const line = openingLine(s.scene, s.difficulty, s.sceneConfig);
  s.history.push({ role: 'customer', text: line });
  return line;
}

export interface TurnResult {
  sessionId: string;
  reply: string;
  directive: string;
  kind: string;
  source: 'llm' | 'local';
  turn: number;
}

/** 一轮对话：导购说的话 → 规则引擎出脚本台词 → LLM 改写 → 校验回退 */
export async function voiceTurn(
  s: VoiceSession,
  guideText: string,
): Promise<TurnResult> {
  const text = String(guideText || '').trim();
  const { state, reply } = nextCustomerReply(s.state, text, {
    persona: s.persona,
    scene: s.scene,
    pressures: s.pressures,
    qa: s.qa,
    rules: s.rules,
    sceneConfig: s.sceneConfig,
  });
  s.state = state;
  if (text) s.history.push({ role: 'guide', text });

  const rewritten = await rewriteCustomerLine({
    persona: {
      id: s.persona.id, name: s.persona.name, identity: s.persona.identity,
      budget: s.persona.budget, need: s.persona.need, personality: s.persona.personality,
      emotion: s.persona.emotion, objection: s.persona.objection, background: s.persona.background,
    },
    scene: { id: s.scene.id, name: s.scene.name, goal: s.scene.goal },
    difficulty: s.difficulty,
    kind: 'normal',
    directive: reply,
    guideText: text,
    history: s.history,
  });

  s.history.push({ role: 'customer', text: rewritten.reply });
  return {
    sessionId: s.id,
    reply: rewritten.reply,
    directive: reply,
    kind: 'normal',
    source: rewritten.source,
    turn: s.state.turn,
  };
}

export function finishVoiceSession(s: VoiceSession, learner: string, store: string): Report {
  const report = scoreSession(s.state, {
    persona: s.persona,
    scene: s.scene,
    pressures: s.pressures,
    learner,
    store,
    rules: s.rules,
    sceneConfig: s.sceneConfig,
  });
  SESSIONS.delete(s.id);
  return report;
}
