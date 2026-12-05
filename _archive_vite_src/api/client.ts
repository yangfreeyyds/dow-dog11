/**
 * 统一接口客户端 —— 手机 H5 与电脑管理后台都只通过这里访问后端。
 *
 * 前后端分离：前端是 Vite 构建的静态产物，后端是 server/index.mjs 提供的 REST 服务。
 * 两端调用同一套 /api/* 接口，接口后端连接同一个共享云数据库，因此天然同步。
 *
 * 开发时 Vite 把 /api 代理到 127.0.0.1:8787；生产时后端同源托管前端，无需跨域。
 */
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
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
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('接口超时（10 秒），请确认后端服务已启动');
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
};
