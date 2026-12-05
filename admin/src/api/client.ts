/**
 * 统一接口客户端 —— 导购端（uni-app）与电脑管理后台（Next.js）都只通过这里访问后端。
 *
 * 前后端分离：后端是 Next.js Route Handlers 提供的 /api/* REST 服务，
 * 两端调用同一套接口，接口后端连接同一个共享云数据库，因此天然同步。
 */
const env: Record<string, string | undefined> = {
  VITE_API_BASE: process.env.NEXT_PUBLIC_API_BASE,
};
import type { GlobalRules, SceneConfig } from '../types/config';
import type { Course, Question, ExamPaper, ExamAttempt } from '../types/learn';
export const API_BASE = (env.VITE_API_BASE || '/api').replace(/\/+$/, '');
export const APP_ID = 'wbapp_waJR5D091g1xJ5SpGVI46X';

export interface ApiRecord {
  record_id: string;
  store_id: string;
  store_name: string;
  guide_id: string;
  guide_name: string;
  persona_id: string;
  scene_id: string;
  difficulty: number;
  turns: number;
  total_score: number;
  dimensions_json: Record<string, number>;
  red_lines_json: string[];
  passed: boolean;
  report_json: Record<string, unknown>;
  device_end: string;
  created_at: string;
  synced_at: string;
  data_status: string;
}

export interface HealthInfo {
  ok: boolean;
  appId: string;
  source: 'cloud' | 'file';
  cloudLinked: boolean;
  message: string;
  time: string;
  service: string;
  version: string;
}

export interface ApiStats {
  total: number;
  passed: number;
  redline: number;
  avg: number;
  passRate: number;
  dimAvg: { name: string; value: number }[];
  byScene: { name: string; count: number }[];
  byPersona: { name: string; count: number }[];
  byStore: { name: string; count: number }[];
  recent: ApiRecord[];
}

export interface ListParams {
  limit?: number;
  q?: string;
  store?: string;
  guide?: string;
  persona?: string;
  scene?: string;
  passed?: 'true' | 'false';
}

/* ---------------- 语义检索类型 ---------------- */
export type RagMode = 'naive' | 'local' | 'global' | 'hybrid' | 'mix';

export interface RagHealth {
  ready: boolean;
  framework?: string;
  embedding?: { model: string; dim: number; baseUrl: string };
  chat?: { model: string };
  index?: Record<string, unknown>;
  reindex?: Record<string, unknown>;
  message?: string;
}

export interface RagEntity {
  entity_name?: string;
  entity_type?: string;
  description?: string;
  file_path?: string;
  [k: string]: unknown;
}

export interface RagRelation {
  src_id?: string;
  tgt_id?: string;
  description?: string;
  keywords?: string;
  file_path?: string;
  [k: string]: unknown;
}

export interface RagChunk {
  content?: string;
  file_path?: string;
  chunk_id?: string;
  [k: string]: unknown;
}

export interface RagSearchData {
  status?: string;
  message?: string;
  data?: {
    entities?: RagEntity[];
    relationships?: RagRelation[];
    chunks?: RagChunk[];
    [k: string]: unknown;
  };
}

/* ---------------- 知识文档 → 问答对类型 ---------------- */

export interface RagDoc {
  id: string;
  name: string;
  ext: string;
  chars: number;
  chunks: number;
  parsedAt: number;
  pairs: number;
}

export interface RagTask {
  parsing: boolean;
  generating: boolean;
  startedAt: number;
  finishedAt: number;
  log: string[];
  error: string | null;
  stats?: Record<string, number> | null;
}

export interface QaPair {
  id: string;
  category: string;
  question: string;
  similar: string;
  keywords: string;
  answer: string;
  action: string;
  redline: string;
  handoff: string;
  ref: string;
  docId: string;
  docName: string;
  source: string;
  updated: string;
  status: string;
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 10000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    });
    let json: Record<string, unknown>;
    try { json = await res.json() as Record<string, unknown>; }
    catch { throw new Error(`接口返回非 JSON（HTTP ${res.status}）`); }
    if (!res.ok || json.ok === false) {
      throw new Error(String(json.message || `接口请求失败（HTTP ${res.status}）`));
    }
    return json as unknown as T;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error(`接口超时（${Math.round(timeoutMs / 1000)} 秒），请确认后端服务已启动`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const qs = (p: ListParams) => {
  const u = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== '') u.set(k, String(v)); });
  const s = u.toString();
  return s ? `?${s}` : '';
};

export const api = {
  health: () => request<HealthInfo>('/health'),

  listRecords: (p: ListParams = {}) =>
    request<{ ok: boolean; rows: ApiRecord[]; total: number; source: string }>(`/records${qs(p)}`),

  getRecord: (id: string) =>
    request<{ ok: boolean; record: ApiRecord; source: string }>(`/records/${encodeURIComponent(id)}`),

  createRecord: (row: Partial<ApiRecord>) =>
    request<{ ok: boolean; record: ApiRecord; source: string; synced: boolean }>('/records', {
      method: 'POST', body: JSON.stringify(row),
    }),

  updateRecord: (id: string, patch: Partial<ApiRecord>) =>
    request<{ ok: boolean; source: string }>(`/records/${encodeURIComponent(id)}`, {
      method: 'PUT', body: JSON.stringify(patch),
    }),

  deleteRecord: (id: string) =>
    request<{ ok: boolean; source: string }>(`/records/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  stats: () => request<{ ok: boolean; stats: ApiStats; source: string }>('/stats'),

  getKnowledge: () =>
    request<{ ok: boolean; map: Record<string, Record<string, string>[]>; tables: number; source: string }>('/knowledge'),

  putKnowledge: (tableId: string, rows: Record<string, string>[]) =>
    request<{ ok: boolean; source: string }>(`/knowledge/${encodeURIComponent(tableId)}`, {
      method: 'PUT', body: JSON.stringify({ rows }),
    }),

  bulkKnowledge: (tables: Record<string, Record<string, string>[]>) =>
    request<{ ok: boolean; tables: number; source: string }>('/knowledge/bulk', {
      method: 'POST', body: JSON.stringify({ tables }),
    }),

  /* ---------------- 陪练配置（场景 / 全局规则） ---------------- */

  /** 全局规则：红线词典、否定豁免词、需求五问、通关线、难度档台词、压力追问 */
  getConfig: () =>
    request<{ ok: boolean; rules: GlobalRules; source: string }>('/config', undefined, 20000),

  putConfig: (rules: GlobalRules) =>
    request<{ ok: boolean; rules: GlobalRules; source: string }>('/config', {
      method: 'PUT', body: JSON.stringify({ rules }),
    }, 20000),

  /** 场景配置列表：开场白分档、必经环节、异议池、绑定、评分口径 */
  getScenes: () =>
    request<{ ok: boolean; scenes: SceneConfig[]; source: string }>('/config/scenes', undefined, 20000),

  putScenes: (scenes: SceneConfig[]) =>
    request<{ ok: boolean; scenes: SceneConfig[]; source: string }>('/config/scenes', {
      method: 'PUT', body: JSON.stringify({ scenes }),
    }, 20000),

  /* ---------------- 教学 · 考试 ---------------- */

  /** 课程与章节 */
  getCourses: () =>
    request<{ ok: boolean; courses: Course[]; source: string }>('/learn/courses', undefined, 20000),

  putCourses: (courses: Course[]) =>
    request<{ ok: boolean; courses: Course[]; source: string }>('/learn/courses', {
      method: 'PUT', body: JSON.stringify({ courses }),
    }, 20000),

  /** 题库 */
  getQuestions: () =>
    request<{ ok: boolean; questions: Question[]; source: string }>('/learn/questions', undefined, 20000),

  putQuestions: (questions: Question[]) =>
    request<{ ok: boolean; questions: Question[]; source: string }>('/learn/questions', {
      method: 'PUT', body: JSON.stringify({ questions }),
    }, 20000),

  /** 试卷：抽题策略 / 权重 / 时长 / 及格线 */
  getPapers: () =>
    request<{ ok: boolean; papers: ExamPaper[]; source: string }>('/learn/papers', undefined, 20000),

  putPapers: (papers: ExamPaper[]) =>
    request<{ ok: boolean; papers: ExamPaper[]; source: string }>('/learn/papers', {
      method: 'PUT', body: JSON.stringify({ papers }),
    }, 20000),

  /** 考试记录（后台看全店） */
  listExamAttempts: () =>
    request<{ ok: boolean; rows: ExamAttempt[]; total: number }>('/exam/attempts', undefined, 20000),

  /* ---------------- 语音：ASR / TTS / 实时对话 ---------------- */

  /** 录音（base64 WAV/WebM/MP3）→ 文字。走服务端 qwen3-asr-flash，密钥不出服务端。 */
  asr: (audioBase64: string, mime = 'audio/wav') =>
    request<{ ok: boolean; text: string; model: string; ms: number }>('/asr', {
      method: 'POST', body: JSON.stringify({ audio: audioBase64, mime }),
    }),

  /** 文字 → 语音（edge-tts），返回音频二进制。失败抛错，调用方回退浏览器朗读。 */
  async tts(text: string, opts: { voice?: string; rate?: string } = {}): Promise<ArrayBuffer> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const res = await fetch(`${API_BASE}/tts`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: opts.voice, rate: opts.rate }),
      });
      if (!res.ok) {
        let msg = `语音合成失败（HTTP ${res.status}）`;
        try { msg = String((await res.json()).message || msg); } catch { /* 非 JSON */ }
        throw new Error(msg);
      }
      return await res.arrayBuffer();
    } finally {
      clearTimeout(timer);
    }
  },

  /** 实时对话：服务端按人设/场景把脚本台词改写成人设口吻（失败回退脚本台词）。 */
  chat: (payload: {
    messages?: { role: 'system' | 'user' | 'assistant'; content: string }[];
    directive?: string;
    persona?: Record<string, string>;
    scene?: Record<string, string>;
    difficulty?: number;
    kind?: string;
    guideText?: string;
    history?: { role: string; text: string }[];
  }) =>
    request<{ ok: boolean; reply: string; kind: string; source: 'llm' | 'local'; ms: number }>('/chat', {
      method: 'POST', body: JSON.stringify(payload),
    }),

  /* ---------------- 语义检索（RAG-Anything + LightRAG） ---------------- */

  /** 检索引擎状态：模型、向量维度、索引规模；未启动时 ready=false */
  ragHealth: () =>
    request<{ ok: boolean; rag: RagHealth }>('/rag/health', undefined, 20000),

  /** 纯检索：返回实体 / 关系 / 原文片段，不调用生成模型 */
  ragSearch: (query: string, mode: RagMode = 'hybrid', topK = 8) =>
    request<{ ok: boolean; query: string; mode: RagMode; ms: number; data: RagSearchData }>(
      '/rag/search',
      { method: 'POST', body: JSON.stringify({ query, mode, topK }) },
      90000,
    ),

  /** 检索 + 生成：基于知识库回答 */
  ragAsk: (query: string, mode: RagMode = 'hybrid', topK = 8) =>
    request<{ ok: boolean; query: string; mode: RagMode; ms: number; answer: string }>(
      '/rag/ask',
      { method: 'POST', body: JSON.stringify({ query, mode, topK }) },
      180000,
    ),

  /** 重建向量索引（云端优先 + 种子数据重新入库） */
  ragReindex: (opts: { only?: string; reset?: boolean } = {}) =>
    request<{ ok: boolean; message: string }>(
      '/rag/reindex',
      { method: 'POST', body: JSON.stringify(opts) },
      20000,
    ),

  /* ---------------- 知识文档 → 问答对 ---------------- */

  /** 已解析文档列表与任务状态 */
  ragDocs: () =>
    request<{ ok: boolean; docs: RagDoc[]; docsDir: string; task: RagTask }>('/rag/docs', undefined, 20000),

  /** 上传知识文档（multipart，不走统一 JSON 请求器） */
  async ragUploadDocs(files: File[]): Promise<{ ok: boolean; saved: string[] }> {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    const res = await fetch(`${API_BASE}/rag/docs/upload`, { method: 'POST', body: form });
    const json = await res.json() as Record<string, unknown>;
    if (!res.ok || json.ok === false) throw new Error(String(json.message || `上传失败（HTTP ${res.status}）`));
    return json as unknown as { ok: boolean; saved: string[] };
  },

  /** 触发解析 rag/docs 下的全部文档 */
  ragParseDocs: () =>
    request<{ ok: boolean; message: string }>('/rag/docs', { method: 'POST', body: '{}' }, 20000),

  /** 问答对列表 + 生成任务状态 */
  ragQaList: (status = 'all') =>
    request<{
      ok: boolean; pairs: QaPair[]; total: number;
      counts: Record<string, number>; stats?: Record<string, number>; task: RagTask;
    }>(`/rag/qa?status=${encodeURIComponent(status)}`, undefined, 30000),

  /** 触发生成（可指定文档） */
  ragGenerateQa: (docIds: string[] = [], perChunk = 3) =>
    request<{ ok: boolean; message: string }>(
      '/rag/qa',
      { method: 'POST', body: JSON.stringify({ docIds, perChunk }) },
      20000,
    ),

  /** 审核：approve / reject / delete */
  ragQaReview: (ids: string[], action: 'approve' | 'reject' | 'delete') =>
    request<{ ok: boolean; changed: number; total: number }>(
      '/rag/qa/review',
      { method: 'POST', body: JSON.stringify({ ids, action }) },
      20000,
    ),

  /** 把已通过的问答对发布进「导购QA」表，返回合并后的整表行 */
  ragQaPublish: (ids: string[] = []) =>
    request<{
      ok: boolean; added: number; skipped: number; total: number;
      source: string; message: string; rows: Record<string, string>[];
    }>('/rag/qa/publish', { method: 'POST', body: JSON.stringify({ ids }) }, 30000),
};
