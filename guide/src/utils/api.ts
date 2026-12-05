/**
 * 统一接口客户端（导购端）
 * 与电脑管理后台调用同一套 /api/*，后端连接同一个共享云数据库，两端天然同步。
 * 用 uni.request 而非 fetch，便于以后同一套代码编译到小程序 / App。
 */

const BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE || '/api').replace(/\/+$/, '');
export const APP_ID = 'wbapp_waJR5D091g1xJ5SpGVI46X';

import type { SceneLite } from './config-types';
import type {
  CourseLite, AttemptLite, ExamStart, ExamResult, ReviewItem,
} from './learn-types';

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

interface UniRes { statusCode: number; data: unknown }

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
function requestBinary(path: string, data: unknown, timeout = 25000): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    uni.request({
      url: BASE + path,
      method: 'POST',
      data: data as Record<string, unknown>,
      header: { 'Content-Type': 'application/json' },
      responseType: 'arraybuffer',
      timeout,
      success: (res: UniRes) => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(res.data as ArrayBuffer);
        else reject(new Error(`语音合成失败（HTTP ${res.statusCode}）`));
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

  /** 文字 → 语音（edge-tts），返回 MP3 二进制 */
  tts: (text: string, opts: { voice?: string; rate?: string } = {}) =>
    requestBinary('/tts', { text, voice: opts.voice, rate: opts.rate }),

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

  /* ---------------- 陪练配置 ---------------- */

  /** 场景配置（后台可配）：大厅按它显示场景、难度范围与适用人设 */
  getSceneConfigs: () =>
    request<{ ok: boolean; scenes: SceneLite[]; source: string }>('/config/scenes', 'GET', undefined, 12000),

  /* ---------------- 教学 · 考试 ---------------- */

  /** 一次拉齐：课程 + 章节 + 试卷概要 + 学习进度 + 考试记录 */
  learnBootstrap: (guideId: string) =>
    request<{
      ok: boolean;
      courses: CourseLite[];
      attempts: AttemptLite[];
      stats: { courses: number; questions: number; drawable: number };
      source: string;
    }>(`/learn${qs({ guideId })}`, 'GET', undefined, 15000),

  /** 标记章节学完（幂等），立即写云端 */
  markChapter: (payload: { guideId: string; courseId: string; chapterId: string }) =>
    request<{ ok: boolean; source: string }>('/learn/progress', 'POST', payload, 12000),

  /** 开始考试：服务端抽题，只下发题面与选项 */
  examStart: (payload: { paperId: string; guideId: string }) =>
    request<ExamStart & { ok: boolean }>('/exam/start', 'POST', payload, 15000),

  /** 交卷：服务端判分，返回成绩、薄弱维度、推荐陪练场景与题目解析 */
  examSubmit: (payload: {
    attemptId: string;
    paperId: string;
    answers: Record<string, unknown>;
    guideId?: string;
    guideName?: string;
    storeName?: string;
    startedAt?: string;
  }) => request<{ ok: boolean; attempt: ExamResult; review: ReviewItem[]; source: string }>(
    '/exam/submit', 'POST', payload, 20000,
  ),

  /* ---------------- 文本会话（与实时语音共用服务端引擎与配置） ---------------- */

  sessionStart: (payload: { personaId: string; sceneId: string; difficulty: number }) =>
    request<{
      ok: boolean;
      sessionId: string;
      firstLine: string;
      difficulty: number;
      persona: Record<string, string>;
      scene: Record<string, string>;
    }>('/session/start', 'POST', payload, 12000),

  sessionTurn: (payload: {
    sessionId: string;
    guideText: string;
    personaId?: string;
    sceneId?: string;
    difficulty?: number;
  }) => request<{
    ok: boolean;
    sessionId: string;
    reply: string;
    directive: string;
    kind: string;
    source: 'llm' | 'local';
    turn: number;
  }>('/session/turn', 'POST', payload, 20000),

  sessionFinish: (payload: {
    sessionId: string;
    guideName?: string;
    storeName?: string;
    guideId?: string;
    storeId?: string;
  }) => request<{
    ok: boolean;
    report: Record<string, unknown>;
    record: ApiRecord;
    synced: boolean;
    source: string;
  }>('/session/finish', 'POST', payload, 20000),

  /** 实时语音对话：签发 LiveKit 房间令牌并创建后端会话 */
  voiceToken: (payload: {
    personaId: string;
    sceneId: string;
    difficulty: number;
    guideName?: string;
    storeName?: string;
    guideId?: string;
    storeId?: string;
  }) => request<{
    ok: boolean;
    token: string;
    url: string;
    room: string;
    sessionId: string;
    firstLine: string;
    difficulty: number;
    persona: { id: string; name: string };
    scene: { id: string; name: string };
  }>('/voice/token', 'POST', payload, 15000),

  /** 结束实时语音会话：后端评分并写入共享成绩库 */
  voiceFinish: (payload: {
    sessionId: string;
    guideName?: string;
    storeName?: string;
    guideId?: string;
    storeId?: string;
  }) => request<{
    ok: boolean;
    report: Record<string, unknown>;
    record: ApiRecord;
    synced: boolean;
    source: string;
  }>('/voice/finish', 'POST', payload, 20000),
};
