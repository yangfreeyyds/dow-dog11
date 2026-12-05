/**
 * 电脑管理后台 · 共享云数据层（v2：前后端分离）
 *
 * 变化：不再由浏览器直连云 SDK（受 Origin 限制），改为调用统一后端 REST 接口。
 * 后端 server/index.mjs 连接同一个共享云数据库 applicationId，手机 H5 也调用同一套接口，
 * 因此「手机端写入 → 电脑端实时可见 / 电脑端改知识库 → 手机端拉取」都是同一份数据。
 *
 * 保留原有导出签名（checkCloud / fetchCloudRecords / pushKnowledge / pullKnowledge），
 * 让已存在的页面无需改动即可继续工作。
 */
import type { Row } from '../types';
import { DIMENSIONS } from '../config';
import { api, APP_ID, type ApiRecord, type HealthInfo } from '../api/client';

export interface CloudStatus {
  connected: boolean;
  message: string;
  source?: 'cloud' | 'file';
  appId?: string;
}

const DIM_KEYS = [...DIMENSIONS];

/** 云端行 → 管理后台表格行（字段契约见 两端数据契约.csv） */
export function toLocal(r: ApiRecord): Row {
  const dims = (r.dimensions_json || {}) as Record<string, number>;
  const reds = (r.red_lines_json || []) as string[];
  const created = String(r.created_at || '');
  return {
    id: String(r.record_id || ''),
    date: created.slice(0, 19).replace('T', ' '),
    learner: String(r.guide_name || '待补充'),
    store: String(r.store_name || '待补充'),
    persona: String(r.persona_id || ''),
    scene: String(r.scene_id || ''),
    turns: String(r.turns || 0),
    total: String(r.total_score || 0),
    d1: String(dims[DIM_KEYS[0]] ?? 0),
    d2: String(dims[DIM_KEYS[1]] ?? 0),
    d3: String(dims[DIM_KEYS[2]] ?? 0),
    d4: String(dims[DIM_KEYS[3]] ?? 0),
    d5: String(dims[DIM_KEYS[4]] ?? 0),
    redlineFlag: reds.length ? '有' : '无',
    redlineDetail: reds.join('、'),
    passed: r.passed ? '是' : '否',
    deviceEnd: String(r.device_end || 'h5'),
    recordId: String(r.record_id || ''),
  } as Row;
}

/** 演示模式产生的本地 Row → 统一接口的成绩行 */
export function localRecordToApi(row: Row): Partial<ApiRecord> {
  const dims: Record<string, number> = {};
  DIM_KEYS.forEach((d, i) => { dims[d] = Number(row[`d${i + 1}`] || 0) || 0; });
  const rawDate = String(row.date || '').replace(' ', 'T');
  const parsed = new Date(rawDate);
  const created = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
  const reds = row.redlineFlag === '有'
    ? String(row.redlineDetail || '').split(/[、,，/]/).map((s) => s.trim()).filter(Boolean)
    : [];
  return {
    record_id: String(row.id || row.recordId || `ADM-${Date.now()}`),
    store_id: String(row.store || '待补充'),
    store_name: String(row.store || ''),
    guide_id: String(row.learner || '待补充'),
    guide_name: String(row.learner || ''),
    persona_id: String(row.persona || '').split(/\s+/)[0] || '',
    scene_id: String(row.scene || '').split(/\s+/)[0] || '',
    difficulty: 3,
    turns: Number(row.turns || 0) || 0,
    total_score: Number(row.total || 0) || 0,
    dimensions_json: dims,
    red_lines_json: reds,
    passed: row.passed === '是',
    report_json: { source: 'admin-demo', problems: row.problems || '', scripts: row.scripts || '' },
    device_end: 'admin-demo',
    created_at: created,
    data_status: '演示',
  };
}

export async function checkCloud(): Promise<CloudStatus> {
  try {
    const h: HealthInfo = await api.health();
    return {
      connected: true,
      source: h.source,
      appId: h.appId || APP_ID,
      message: h.source === 'cloud'
        ? `统一后端已连通共享云数据库（${h.appId || APP_ID}）· 手机 H5 与电脑后台实时同步`
        : '统一后端已运行，但共享云数据库暂不可达：已启用本地持久层，恢复后自动回补；两端仍通过同一套接口读写',
    };
  } catch (e) {
    return {
      connected: false,
      source: 'file',
      appId: APP_ID,
      message: `统一后端未连通：${e instanceof Error ? e.message : String(e)}。请先执行 npm run serve（或 npm run dev 由 Vite 代理 /api）；当前显示本机记录。`,
    };
  }
}

export async function fetchCloudRecords(): Promise<{ ok: boolean; rows: Row[]; message?: string }> {
  try {
    const r = await api.listRecords({ limit: 500 });
    return { ok: true, rows: r.rows.map(toLocal) };
  } catch (e) {
    return { ok: false, rows: [], message: e instanceof Error ? e.message : String(e) };
  }
}

/** 演示模式新增一条成绩 → 走统一接口写入共享数据层 */
export async function pushLocalRecord(row: Row): Promise<{ ok: boolean; synced: boolean; message?: string }> {
  try {
    const r = await api.createRecord(localRecordToApi(row));
    return { ok: true, synced: r.synced };
  } catch (e) {
    return { ok: false, synced: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function deleteSharedRecord(recordId: string): Promise<{ ok: boolean; message?: string }> {
  try { await api.deleteRecord(recordId); return { ok: true }; }
  catch (e) { return { ok: false, message: e instanceof Error ? e.message : String(e) }; }
}

export async function pushKnowledge(tables: Record<string, Row[]>): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await api.bulkKnowledge(tables);
    return { ok: true, message: `已通过统一接口推送 ${r.tables} 张表到共享数据层（数据源：${r.source === 'cloud' ? '共享云数据库' : '本地持久层'}）` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export async function pullKnowledge(): Promise<{ ok: boolean; map: Record<string, Row[]>; message?: string }> {
  try {
    const r = await api.getKnowledge();
    return { ok: true, map: r.map };
  } catch (e) {
    return { ok: false, map: {}, message: e instanceof Error ? e.message : String(e) };
  }
}
