// 共享数据层：手机端写、电脑端读，同一 applicationId。失败时明确标注「未同步」，不静默降级。
const { cloud } = require('./cloud');

const KEY_PENDING = 'yadea_pending_records';
const KEY_LOCAL = 'yadea_local_records';
const KEY_PROFILE = 'yadea_profile';

function nowISO() {
  const d = new Date();
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}+08:00`;
}

function profile() {
  return wx.getStorageSync(KEY_PROFILE) || { storeId: '', storeName: '', guideId: '', guideName: '' };
}
function saveProfile(p) { wx.setStorageSync(KEY_PROFILE, p); }

function localRecords() { return wx.getStorageSync(KEY_LOCAL) || []; }
function cacheLocal(r) {
  const list = localRecords();
  list.unshift(r);
  wx.setStorageSync(KEY_LOCAL, list.slice(0, 200));
}
function pendingRecords() { return wx.getStorageSync(KEY_PENDING) || []; }

function makeRecordId(p) {
  const stamp = nowISO().replace(/[-:T+]/g, '').slice(0, 14);
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${p.storeId || 'STORE'}-${p.guideId || 'GUIDE'}-${stamp}-${rnd}`;
}

// 报告对象 → 云端行（字段契约见 两端数据契约.csv）
function toRow(r) {
  return {
    record_id: r.recordId,
    store_id: r.storeId || '待补充',
    store_name: r.storeName || '',
    guide_id: r.guideId || '待补充',
    guide_name: r.guideName || '',
    persona_id: r.personaId || '',
    scene_id: r.sceneId || '',
    difficulty: r.difficulty || 1,
    turns: r.turns || 0,
    total_score: r.totalScore || 0,
    dimensions_json: r.dimensions || {},
    red_lines_json: r.redLines || [],
    passed: !!r.passed,
    report_json: r.report || {},
    device_end: 'miniprogram',
    created_at: r.createdAt || nowISO(),
    synced_at: nowISO(),
    data_status: '示例',
  };
}
function fromRow(row) {
  return {
    recordId: row.record_id, storeId: row.store_id, storeName: row.store_name,
    guideId: row.guide_id, guideName: row.guide_name,
    personaId: row.persona_id, sceneId: row.scene_id,
    difficulty: row.difficulty, turns: row.turns,
    totalScore: row.total_score, dimensions: row.dimensions_json || {},
    redLines: row.red_lines_json || [], passed: row.passed,
    report: row.report_json || {}, createdAt: row.created_at,
    syncedAt: row.synced_at, dataStatus: row.data_status,
    synced: true,
  };
}

// 结束训练后调用：先写云端，失败则本地暂存并明确返回 synced=false。
async function saveRecord(report) {
  const p = profile();
  const rec = {
    recordId: makeRecordId(p),
    storeId: p.storeId, storeName: p.storeName,
    guideId: p.guideId, guideName: p.guideName,
    personaId: report.meta.personaId, sceneId: report.meta.sceneId,
    difficulty: report.meta.difficulty, turns: report.meta.turns,
    totalScore: report.totalScore, dimensions: report.dimensions,
    redLines: report.redLines, passed: report.passed,
    report, createdAt: nowISO(),
  };
  try {
    const { data, error } = await cloud.database.from('training_records').insert([toRow(rec)]).select();
    if (error) throw error;
    cacheLocal({ ...rec, synced: true });
    return { ok: true, synced: true, record: rec, data };
  } catch (e) {
    const pending = pendingRecords();
    pending.push(rec);
    wx.setStorageSync(KEY_PENDING, pending);
    cacheLocal({ ...rec, synced: false });
    return { ok: true, synced: false, record: rec, message: '云端未同步，已暂存本地（我的页可重试）' };
  }
}

async function retryPending() {
  const list = pendingRecords();
  const left = [];
  for (let i = 0; i < list.length; i += 1) {
    try {
      const { error } = await cloud.database.from('training_records').insert([toRow(list[i])]);
      if (error) throw error;
    } catch (e) { left.push(list[i]); }
  }
  wx.setStorageSync(KEY_PENDING, left);
  return { retried: list.length, left: left.length };
}

// 我的页 / 电脑后台共用：优先云端，失败回本地缓存并明确标注来源。
async function listRecords() {
  try {
    const { data, error } = await cloud.database
      .from('training_records')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    const rows = (data || []).map(fromRow);
    return { ok: true, source: 'cloud', rows };
  } catch (e) {
    return { ok: false, source: 'local', rows: localRecords(), message: '云端不可达，显示本机缓存' };
  }
}

// 知识库：PC 后台导入后，小程序启动拉一次覆盖内嵌种子（以表为单位整体替换）。
async function loadKnowledge() {
  try {
    const { data, error } = await cloud.database.from('knowledge_rows').select('*');
    if (error) throw error;
    const map = {};
    (data || []).forEach((r) => { map[r.table_id] = r.rows_json || []; });
    return { ok: true, map };
  } catch (e) {
    return { ok: false, map: {}, message: '知识库云端不可达，使用随包终版数据' };
  }
}

async function saveKnowledge(tableId, rows) {
  const payload = { table_id: tableId, rows_json: rows, updated_by: 'admin', updated_at: nowISO(), data_status: '示例' };
  const { data, error } = await cloud.database.from('knowledge_rows').upsert([payload], { onConflict: 'table_id' }).select();
  return { data, error };
}

module.exports = {
  profile, saveProfile, nowISO, pendingRecords, localRecords,
  saveRecord, retryPending, listRecords, loadKnowledge, saveKnowledge, toRow, fromRow,
};
