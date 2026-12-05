/**
 * 统一接口客户端（导购端）
 * 与电脑管理后台调用同一套 /api/*，后端连接同一个共享云数据库，两端天然同步。
 * 用 uni.request 而非 fetch，便于以后同一套代码编译到小程序 / App。
 */

const BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE || '/api').replace(/\/+$/, '');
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
  synced_at?: string;
  data_status: string;
}

interface UniRes { statusCode: number; data: unknown; header?: Record<string, string> }

function request<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', data?: unknown, timeout = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: BASE + path,
      method,
      data: data as Record<string, unknown> | undefined,
      header: { 'Content-Type': 'application/json' },
      timeout,
      success: (res: UniRes) => {
        const body = res.data as Record<string, unknown>;
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.ok !== false) {
          resolve(body as unknown as T);
        } else {
          reject(new Error(String((body && body.message) || `接口请求失败（HTTP ${res.statusCode}）`)));
        }
      },
      fail: (err: { errMsg?: string }) => reject(new Error(err.errMsg || '网络请求失败')),
    });
  });
}

/** 二进制响应（语音合成） */
function requestBinary(path: string, data: unknown, timeout = 25000): Promise<{ buffer: ArrayBuffer; mime: string }> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: BASE + path,
      method: 'POST',
      data: data as Record<string, unknown>,
      header: { 'Content-Type': 'application/json' },
      responseType: 'arraybuffer',
      timeout,
      success: (res: UniRes) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // 本地 Kokoro 返回 audio/wav，云端返回 audio/mpeg，按响应头取真实类型
          const h = (res.header || {}) as Record<string, string>;
          const mime = h['content-type'] || h['Content-Type'] || 'audio/mpeg';
          resolve({ buffer: res.data as ArrayBuffer, mime });
        } else {
          reject(new Error(`语音合成失败（HTTP ${res.statusCode}）`));
        }
      },
      fail: (err: { errMsg?: string }) => reject(new Error(err.errMsg || '语音合成请求失败')),
    });
  });
}

const qs = (p: Record<string, string | number | undefined>) => {
  const parts: string[] = [];
  Object.entries(p).forEach(([k, v]) => {
    if (v !== undefined && v !== '') parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  });
  return parts.length ? `?${parts.join('&')}` : '';
};

export interface HealthInfo {
  ok: boolean; appId: string; source: 'cloud' | 'file'; cloudLinked: boolean; message: string;
  voice?: {
    asr: { configured: boolean; model: string };
    tts: { configured: boolean; engine: string; defaultVoice: string };
    chat: { configured: boolean; model: string };
  };
}

export const api = {
  health: () => request<HealthInfo>('/health', 'GET', undefined, 8000),

  listRecords: (p: Record<string, string | number | undefined> = {}) =>
    request<{ ok: boolean; rows: ApiRecord[]; total: number; source: string }>(`/records${qs(p)}`),

  createRecord: (row: Partial<ApiRecord>) =>
    request<{ ok: boolean; record: ApiRecord; source: string; synced: boolean }>('/records', 'POST', row),

  getKnowledge: () =>
    request<{ ok: boolean; map: Record<string, Record<string, string>[]>; tables: number; source: string }>('/knowledge'),

  /** 录音 → 文字（服务端 qwen3-asr-flash，密钥不出服务端） */
  asr: (audioBase64: string, mime = 'audio/wav') =>
    request<{ ok: boolean; text: string; model: string; ms: number; empty?: boolean }>('/asr', 'POST', { audio: audioBase64, mime }, 30000),

  /** 文字 → 语音（本地 Kokoro 优先，降级 edge-tts），返回音频与真实 MIME */
  tts: (text: string, opts: { voice?: string; rate?: string; speed?: number } = {}) =>
    requestBinary('/tts', { text, voice: opts.voice, rate: opts.rate, speed: opts.speed }),

  /** 实时对话：把本地规则引擎给出的脚本台词改写成人设口吻 */
  chat: (payload: {
    directive: string;
    kind?: string;
    persona?: Record<string, string>;
    scene?: Record<string, string>;
    difficulty?: number;
    guideText?: string;
    history?: { role: string; text: string }[];
  }) => request<{ ok: boolean; reply: string; kind: string; source: 'llm' | 'local'; ms: number }>('/chat', 'POST', payload, 12000),
};
