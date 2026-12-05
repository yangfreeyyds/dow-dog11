/**
 * 导购端本地辅助存储：训练身份、待同步队列、成绩缓存。
 * 真实数据一律走统一接口；这里只存「本机身份」与「接口暂时写不进去时的暂存」。
 */
import type { ApiRecord } from './api';
import type { MobileReport } from './engine';

const KEY_PROFILE = 'yadea_guide_profile';
const KEY_PENDING = 'yadea_guide_pending';
const KEY_CACHE = 'yadea_guide_cache';
const KEY_VOICE = 'yadea_guide_voice';

export interface Profile {
  storeId: string; storeName: string; guideId: string; guideName: string;
}
const EMPTY: Profile = { storeId: '', storeName: '', guideId: '', guideName: '' };

export interface VoicePrefs { autoSpeak: boolean; voice: string; rate: string }

function read<T>(key: string, fallback: T): T {
  try {
    const raw = uni.getStorageSync(key);
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { uni.setStorageSync(key, JSON.stringify(value)); } catch { /* 存储不可用时静默降级 */ }
}

export const getProfile = (): Profile => ({ ...EMPTY, ...read<Partial<Profile>>(KEY_PROFILE, {}) });
export const saveProfile = (p: Profile) => write(KEY_PROFILE, p);

export const getPending = (): Partial<ApiRecord>[] => read<Partial<ApiRecord>[]>(KEY_PENDING, []);
export const addPending = (rec: Partial<ApiRecord>) => write(KEY_PENDING, [rec, ...getPending()].slice(0, 200));
export const setPending = (list: Partial<ApiRecord>[]) => write(KEY_PENDING, list);

export const getCache = (): ApiRecord[] => read<ApiRecord[]>(KEY_CACHE, []);
export const cacheRecord = (r: ApiRecord) => write(KEY_CACHE, [r, ...getCache()].slice(0, 200));

export const getVoicePrefs = (): VoicePrefs => ({
  autoSpeak: true, voice: 'zh-CN-XiaoxiaoNeural', rate: '+0%',
  ...read<Partial<VoicePrefs>>(KEY_VOICE, {}),
});
export const saveVoicePrefs = (p: VoicePrefs) => write(KEY_VOICE, p);

export function nowISO(): string {
  const d = new Date();
  const pad = (n: number) => (n < 10 ? '0' + n : String(n));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}+08:00`;
}

export function makeRecordId(p: Profile): string {
  const stamp = nowISO().replace(/[-:T+]/g, '').slice(0, 14);
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${p.storeId || 'STORE'}-${p.guideId || 'GUIDE'}-${stamp}-${rnd}`;
}

/** 报告对象 → 统一接口的成绩行（字段契约见 两端数据契约.csv） */
export function reportToApi(report: MobileReport, p: Profile): Partial<ApiRecord> {
  return {
    record_id: makeRecordId(p),
    store_id: p.storeId || '待补充',
    store_name: p.storeName || '',
    guide_id: p.guideId || '待补充',
    guide_name: p.guideName || '',
    persona_id: report.meta.personaId,
    scene_id: report.meta.sceneId,
    difficulty: report.meta.difficulty,
    turns: report.meta.turns,
    total_score: report.totalScore,
    dimensions_json: report.dimensions,
    red_lines_json: report.redLines,
    passed: report.passed,
    report_json: report as unknown as Record<string, unknown>,
    device_end: 'uniapp-h5',
    created_at: nowISO(),
    data_status: '示例',
  };
}
