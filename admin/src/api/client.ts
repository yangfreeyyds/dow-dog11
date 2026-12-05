/**
 * 统一接口客户端 —— 导购端（uni-app）与电脑管理后台（Next.js）都只通过这里访问后端。
 *
 * 前后端分离：后端是 Next.js Route Handlers 提供的 /api/* REST 服务，
 * 两端调用同一套接口，接口后端连接同一个共享云数据库，因此天然同步。
 */
const env: Record<string, string | undefined> = {
  VITE_API_BASE: process.env.NEXT_PUBLIC_API_BASE,
};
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

  /* ---------------- 语音：ASR / TTS / 实时对话 ---------------- */

  /** 录音（base64 WAV/WebM/MP3）→ 文字。走服务端 qwen3-asr-flash，密钥不出服务端。 */
  asr: (audioBase64: string, mime = 'audio/wav') =>
    request<{ ok: boolean; text: string; model: string; ms: number }>('/asr', {
      method: 'POST', body: JSON.stringify({ audio: audioBase64, mime }),
    }),

  /**
   * 文字 → 语音。服务端本地 Kokoro 优先，失败自动降级 edge-tts。
   * 返回 { buffer, mime, engine }，mime 决定前端用 WAV 还是 MP3 播放。
   */
  async tts(
    text: string,
    opts: { voice?: string; rate?: string; speed?: number } = {},
  ): Promise<{ buffer: ArrayBuffer; mime: string; engine: string }> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25000);
    try {
      const res = await fetch(`${API_BASE}/tts`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: opts.voice, rate: opts.rate, speed: opts.speed }),
      });
      if (!res.ok) {
        let msg = `语音合成失败（HTTP ${res.status}）`;
        try { msg = String((await res.json()).message || msg); } catch { /* 非 JSON */ }
        throw new Error(msg);
      }
      return {
        buffer: await res.arrayBuffer(),
        mime: res.headers.get('Content-Type') || 'audio/mpeg',
        engine: res.headers.get('X-TTS-Engine') || 'unknown',
      };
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
};
