/**
 * RAG 知识库客户端（服务端专用）
 *
 * 管理后台通过 /api/rag/* 调本地 RAG 服务（rag/server.py，RAG-Anything + LightRAG）。
 * RAG 服务不可达时返回明确错误，由前端提示「语义检索未启动」，不影响表格管理与本地规则评分。
 */
const BASE = (process.env.RAG_BASE_URL || 'http://127.0.0.1:8799').replace(/\/+$/, '');

export interface RagHealth {
  ready: boolean;
  framework?: string;
  embedding?: { model: string; dim: number; baseUrl: string };
  chat?: { model: string };
  index?: Record<string, unknown>;
  reindex?: Record<string, unknown>;
  message?: string;
}

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 60000): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const raw = await res.text();
  let data: unknown = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 200) }; }
  if (!res.ok) {
    const msg = (data as { message?: string })?.message || `RAG 服务返回 HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export async function ragHealth(): Promise<RagHealth> {
  try {
    return await call<RagHealth>('/health', {}, 20000);
  } catch (e) {
    return { ready: false, message: `RAG 服务未启动（${BASE}）：${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function ragSearch(query: string, mode = 'hybrid', topK = 8) {
  return call<{ ok: boolean; ms: number; data: Record<string, unknown> }>(
    '/search',
    { method: 'POST', body: JSON.stringify({ query, mode, topK }) },
    90000,
  );
}

export async function ragAsk(query: string, mode = 'hybrid', topK = 8) {
  return call<{ ok: boolean; ms: number; answer: string }>(
    '/ask',
    { method: 'POST', body: JSON.stringify({ query, mode, topK }) },
    180000,
  );
}

export async function ragReindex(opts: { only?: string; reset?: boolean } = {}) {
  return call<{ ok: boolean; message: string }>(
    '/reindex',
    { method: 'POST', body: JSON.stringify(opts) },
    20000,
  );
}
