/**
 * 统一数据访问层（服务端专用）
 *
 * 导购端（uni-app）与电脑管理后台（Next.js）都只调用 /api/*，
 * 由这里连接同一个共享云数据库（应用 WB_APP_ID 的 training_records / knowledge_rows），
 * 因此两端天然同步。云端不可达时降级到 .data/db.json 本地持久层，恢复后自动回补。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

export const APP_ID = process.env.WB_APP_ID || 'wbapp_waJR5D091g1xJ5SpGVI46X';
const ENDPOINT = process.env.WB_ENDPOINT || 'https://mp-api.app.workbuddy.host';
const PUBLISHABLE_KEY = process.env.WB_PUBLISHABLE_KEY
  || 'wbpk_waJR5D091g1xJ5SpGVI46X_9OikYCzV2IThQxW6INqrRbeTLM2PTsVt';

const cloud = createWorkBuddyCloud({ endpoint: ENDPOINT, publishableKey: PUBLISHABLE_KEY });
// SDK 的 database 泛型默认把行类型推成 never；这里按 PostgREST 语义宽松使用
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = cloud.database as any;

/* ------------------------------ 本地兜底 ------------------------------ */
const DATA_DIR = path.join(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

interface FileDb {
  records: Record<string, unknown>[];
  knowledge: Record<string, unknown[]>;
  config: Record<string, unknown>;
}

function loadFile(): FileDb {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return {
      records: Array.isArray(parsed.records) ? parsed.records : [],
      knowledge: parsed.knowledge && typeof parsed.knowledge === 'object' ? parsed.knowledge : {},
      config: parsed.config && typeof parsed.config === 'object' ? parsed.config : {},
    };
  } catch {
    return { records: [], knowledge: {}, config: {} };
  }
}
let fileDb: FileDb = loadFile();

function saveFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(fileDb, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}
function putFileRecord(row: Record<string, unknown>) {
  const i = fileDb.records.findIndex((r) => r.record_id === row.record_id);
  const merged = { ...(i >= 0 ? fileDb.records[i] : {}), ...row, pending: false };
  if (i >= 0) fileDb.records[i] = merged;
  else fileDb.records.unshift(merged);
  saveFile();
}
function markPending(recordId: string) {
  const r = fileDb.records.find((x) => x.record_id === recordId);
  if (r) { r.pending = true; saveFile(); }
}

/* ------------------------------ 云端探测与回补 ------------------------------ */
let cloudLinked = false;
let lastProbe = 0;

export async function probeCloud(force = false): Promise<boolean> {
  if (!force && Date.now() - lastProbe < 5000) return cloudLinked;
  lastProbe = Date.now();
  try {
    const { error } = await db.from('training_records').select('id').limit(1);
    cloudLinked = !error;
  } catch {
    cloudLinked = false;
  }
  if (cloudLinked) await drainPending();
  return cloudLinked;
}

async function drainPending() {
  const pending = fileDb.records.filter((r) => r.pending);
  for (const row of pending) {
    try {
      const { pending: _p, ...payload } = row;
      const { error } = await db.from('training_records').upsert([payload], { onConflict: 'record_id' });
      if (!error) putFileRecord(payload);
    } catch { /* 保持 pending，下次继续 */ }
  }
}

/* ------------------------------ 成绩 ------------------------------ */
export type Rec = Record<string, unknown>;

export async function readRecords(): Promise<{ rows: Rec[]; source: 'cloud' | 'file' }> {
  if (await probeCloud()) {
    try {
      const { data, error } = await db.from('training_records')
        .select('*').order('created_at', { ascending: false }).limit(1000);
      if (!error) return { rows: (data || []).map((r: Rec) => ({ ...r, pending: false })) as Rec[], source: 'cloud' };
    } catch { /* 落到本地 */ }
  }
  return { rows: fileDb.records.map((r) => ({ ...r })), source: 'file' };
}

export async function writeRecord(row: Rec): Promise<{ ok: boolean; source: 'cloud' | 'file' }> {
  putFileRecord(row);
  if (await probeCloud()) {
    try {
      const { pending: _p, ...payload } = row;
      const { error } = await db.from('training_records').upsert([payload], { onConflict: 'record_id' });
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* 标记待回补 */ }
  }
  markPending(String(row.record_id));
  return { ok: true, source: 'file' };
}

export async function patchRecord(id: string, patch: Rec): Promise<{ ok: boolean; source: 'cloud' | 'file' }> {
  const local = fileDb.records.find((r) => r.record_id === id);
  if (local) { Object.assign(local, patch); saveFile(); }
  if (await probeCloud()) {
    try {
      const { error } = await db.from('training_records').update(patch).eq('record_id', id);
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: !!local, source: 'file' };
}

export async function removeRecord(id: string): Promise<{ ok: boolean; source: 'cloud' | 'file' }> {
  fileDb.records = fileDb.records.filter((r) => r.record_id !== id);
  saveFile();
  if (await probeCloud()) {
    try {
      const { error } = await db.from('training_records').delete().eq('record_id', id);
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: true, source: 'file' };
}

/* ------------------------------ 知识库 ------------------------------ */
export async function readKnowledge(): Promise<{ map: Record<string, unknown[]>; source: 'cloud' | 'file' }> {
  if (await probeCloud()) {
    try {
      const { data, error } = await db.from('knowledge_rows').select('*');
      if (!error) {
        const map: Record<string, unknown[]> = {};
        (data || []).forEach((r: Rec) => { map[String(r.table_id)] = (r.rows_json || []) as unknown[]; });
        return { map, source: 'cloud' };
      }
    } catch { /* 落到本地 */ }
  }
  return { map: { ...fileDb.knowledge }, source: 'file' };
}

export async function writeKnowledge(tableId: string, rows: unknown[]): Promise<{ ok: boolean; source: 'cloud' | 'file' }> {
  fileDb.knowledge[tableId] = rows;
  saveFile();
  const payload = {
    table_id: tableId, rows_json: rows, updated_by: 'admin',
    updated_at: new Date().toISOString(), data_status: '示例',
  };
  if (await probeCloud()) {
    try {
      const { error } = await db.from('knowledge_rows').upsert([payload], { onConflict: 'table_id' });
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: true, source: 'file' };
}

/* ------------------------------ 陪练配置 ------------------------------ */
/**
 * 配置与知识库共用 knowledge_rows 表（零 DDL，复用云端优先 + 本地兜底 + 回补），
 * 用 cfg_ 前缀区分：cfg_global 存全局规则对象，cfg_scenes 存场景配置数组。
 * 导购端直接从 /api/knowledge 的 map 里就能读到，无需额外接口。
 */
export const CFG_GLOBAL = 'cfg_global';
export const CFG_SCENES = 'cfg_scenes';

export async function readConfig<T>(key: string): Promise<{ value: T | null; source: 'cloud' | 'file' }> {
  if (await probeCloud()) {
    try {
      const { data, error } = await db.from('knowledge_rows').select('*').eq('table_id', key).limit(1);
      const row = !error && Array.isArray(data) && data.length ? (data[0] as Rec) : null;
      if (row && row.rows_json != null) return { value: row.rows_json as T, source: 'cloud' };
    } catch { /* 落到本地 */ }
  }
  const local = fileDb.config[key];
  return { value: local === undefined ? null : (local as T), source: 'file' };
}

export async function writeConfig(key: string, value: unknown): Promise<{ ok: boolean; source: 'cloud' | 'file' }> {
  fileDb.config[key] = value;
  saveFile();
  const payload = {
    table_id: key, rows_json: value, updated_by: 'admin',
    updated_at: new Date().toISOString(), data_status: '配置',
  };
  if (await probeCloud()) {
    try {
      const { error } = await db.from('knowledge_rows').upsert([payload], { onConflict: 'table_id' });
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: true, source: 'file' };
}

/* ------------------------------ 业务：规范化 / 筛选 / 统计 ------------------------------ */
export const DIM_KEYS = ['产品知识', '需求挖掘', '异议处理', '成交引导', '合规表达'];

export function nowISO() { return new Date().toISOString(); }

export function normalizeRecord(input: Record<string, unknown>): Rec {
  const src = input || {};
  const created = src.created_at ? String(src.created_at) : nowISO();
  const dims = src.dimensions_json && typeof src.dimensions_json === 'object'
    ? (src.dimensions_json as Record<string, unknown>) : {};
  const reds = Array.isArray(src.red_lines_json) ? src.red_lines_json : [];
  const rid = String(src.record_id || '').trim()
    || `H5-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  return {
    record_id: rid,
    store_id: String(src.store_id || '待补充'),
    store_name: String(src.store_name || ''),
    guide_id: String(src.guide_id || '待补充'),
    guide_name: String(src.guide_name || ''),
    persona_id: String(src.persona_id || ''),
    scene_id: String(src.scene_id || ''),
    difficulty: Number(src.difficulty) || 1,
    turns: Number(src.turns) || 0,
    total_score: Number(src.total_score) || 0,
    dimensions_json: DIM_KEYS.reduce((acc: Record<string, number>, k) => {
      acc[k] = Number((dims as Record<string, unknown>)[k] ?? 0) || 0;
      return acc;
    }, {}),
    red_lines_json: reds.map(String),
    passed: !!src.passed,
    report_json: src.report_json && typeof src.report_json === 'object' ? src.report_json : {},
    device_end: String(src.device_end || 'h5'),
    created_at: created,
    synced_at: nowISO(),
    data_status: String(src.data_status || '示例'),
  };
}

export function filterRecords(rows: Rec[], q: Record<string, string>): Rec[] {
  const kw = String(q.q || '').trim().toLowerCase();
  return rows.filter((r) => {
    if (q.store && String(r.store_name || '').indexOf(q.store) < 0 && String(r.store_id || '').indexOf(q.store) < 0) return false;
    if (q.guide && String(r.guide_name || '').indexOf(q.guide) < 0 && String(r.guide_id || '').indexOf(q.guide) < 0) return false;
    if (q.persona && String(r.persona_id || '').indexOf(q.persona) < 0) return false;
    if (q.scene && String(r.scene_id || '').indexOf(q.scene) < 0) return false;
    if (q.passed === 'true' && !r.passed) return false;
    if (q.passed === 'false' && r.passed) return false;
    if (kw) {
      const hay = [r.record_id, r.guide_name, r.store_name, r.persona_id, r.scene_id].join(' ').toLowerCase();
      if (hay.indexOf(kw) < 0) return false;
    }
    return true;
  });
}

export interface Stats {
  total: number; passed: number; redline: number; avg: number; passRate: number;
  dimAvg: { name: string; value: number }[];
  byScene: { name: string; count: number }[];
  byPersona: { name: string; count: number }[];
  byStore: { name: string; count: number }[];
  recent: Rec[];
}

export function buildStats(rows: Rec[]): Stats {
  const total = rows.length;
  const passed = rows.filter((r) => r.passed).length;
  const redline = rows.filter((r) => ((r.red_lines_json as unknown[]) || []).length > 0).length;
  const avg = total ? Math.round(rows.reduce((a, r) => a + (Number(r.total_score) || 0), 0) / total) : 0;
  const dimAvg = DIM_KEYS.map((k) => (total
    ? Math.round(rows.reduce((a, r) => a + (Number(((r.dimensions_json || {}) as Record<string, unknown>)[k]) || 0), 0) / total)
    : 0));
  const groupBy = (key: string) => {
    const m: Record<string, number> = {};
    rows.forEach((r) => { const k = String(r[key] || '未填'); m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ name, count }));
  };
  return {
    total, passed, redline, avg,
    passRate: total ? Math.round((passed / total) * 100) : 0,
    dimAvg: DIM_KEYS.map((k, i) => ({ name: k, value: dimAvg[i] })),
    byScene: groupBy('scene_id'), byPersona: groupBy('persona_id'), byStore: groupBy('store_name'),
    recent: rows.slice(0, 5),
  };
}
