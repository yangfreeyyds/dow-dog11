/**
 * 雅迪导购 AI 陪练 · 统一后端 REST 服务
 *
 * 职责：
 *  1) 提供 /api/* 接口，手机 H5 与电脑管理后台都只调用这一套接口；
 *  2) 数据落到「同一个共享云数据库」（应用 wbapp_waJR5D091g1xJ5SpGVI46X 的
 *     training_records / knowledge_rows 两张表），两端天然同步；
 *  3) 云端不可达时自动降级到 server/data/db.json 本地持久层，并在恢复后回补；
 *  4) 同源托管前端构建产物 dist/，一个网址同时服务手机端与电脑端。
 *
 * 启动：node server/index.mjs   （PORT 默认 8787，绑定 0.0.0.0）
 * 说明：publishableKey 是公开可分发的应用公钥，不是私密密钥；也可通过环境变量覆盖。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DIST = path.join(ROOT, 'dist');
const DATA_DIR = path.join(HERE, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

const APP_ID = process.env.WB_APP_ID || 'wbapp_waJR5D091g1xJ5SpGVI46X';
const ENDPOINT = process.env.WB_ENDPOINT || 'https://mp-api.app.workbuddy.host';
const PUBLISHABLE_KEY = process.env.WB_PUBLISHABLE_KEY || 'wbpk_waJR5D091g1xJ5SpGVI46X_9OikYCzV2IThQxW6INqrRbeTLM2PTsVt';
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';

const cloud = createWorkBuddyCloud({ endpoint: ENDPOINT, publishableKey: PUBLISHABLE_KEY });

/* ------------------------------------------------------------------ */
/* 本地兜底持久层（与云端互为镜像，保证「一定跑得起来」）              */
/* ------------------------------------------------------------------ */
function loadFile() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { records: Array.isArray(parsed.records) ? parsed.records : [], knowledge: parsed.knowledge && typeof parsed.knowledge === 'object' ? parsed.knowledge : {} };
  } catch {
    return { records: [], knowledge: {} };
  }
}
let fileDb = loadFile();
function saveFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(fileDb, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}
function putFileRecord(row) {
  const i = fileDb.records.findIndex((r) => r.record_id === row.record_id);
  const merged = { ...(i >= 0 ? fileDb.records[i] : {}), ...row, pending: false };
  if (i >= 0) fileDb.records[i] = merged;
  else fileDb.records.unshift(merged);
  saveFile();
}
function markPending(recordId) {
  const r = fileDb.records.find((x) => x.record_id === recordId);
  if (r) { r.pending = true; saveFile(); }
}

let cloudLinked = false;
let lastProbe = 0;
async function probeCloud(force = false) {
  if (!force && Date.now() - lastProbe < 5000) return cloudLinked;
  lastProbe = Date.now();
  try {
    const { error } = await cloud.database.from('training_records').select('id').limit(1);
    cloudLinked = !error;
  } catch {
    cloudLinked = false;
  }
  if (cloudLinked) await drainPending();
  return cloudLinked;
}
// 云端恢复后，把降级期间暂存的行幂等回补（record_id 唯一键 upsert）
async function drainPending() {
  const pending = fileDb.records.filter((r) => r.pending);
  for (const row of pending) {
    try {
      const { pending: _pending, ...payload } = row;
      const { error } = await cloud.database.from('training_records').upsert([payload], { onConflict: 'record_id' });
      if (!error) { putFileRecord(payload); }
    } catch { /* 保持 pending，下次继续 */ }
  }
}

/* ------------------------------------------------------------------ */
/* 数据访问：云端优先，失败自动降级，写操作双写镜像                    */
/* ------------------------------------------------------------------ */
async function readRecords() {
  if (await probeCloud()) {
    try {
      const { data, error } = await cloud.database.from('training_records')
        .select('*').order('created_at', { ascending: false }).limit(1000);
      if (!error) return { rows: (data || []).map((r) => ({ ...r, pending: false })), source: 'cloud' };
    } catch { /* 落到本地 */ }
  }
  return { rows: fileDb.records.map((r) => ({ ...r })), source: 'file' };
}
async function writeRecord(row) {
  putFileRecord(row);                       // 本地镜像永远先成功
  if (await probeCloud()) {
    try {
      const { pending: _pending, ...payload } = row;
      const { error } = await cloud.database.from('training_records').upsert([payload], { onConflict: 'record_id' });
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* 标记待回补 */ }
  }
  markPending(row.record_id);
  return { ok: true, source: 'file' };     // 不静默假装已上云
}
async function patchRecord(id, patch) {
  const local = fileDb.records.find((r) => r.record_id === id);
  if (local) { Object.assign(local, patch); saveFile(); }
  if (await probeCloud()) {
    try {
      const { error } = await cloud.database.from('training_records').update(patch).eq('record_id', id);
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: !!local, source: 'file' };
}
async function removeRecord(id) {
  fileDb.records = fileDb.records.filter((r) => r.record_id !== id);
  saveFile();
  if (await probeCloud()) {
    try {
      const { error } = await cloud.database.from('training_records').delete().eq('record_id', id);
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: true, source: 'file' };
}
async function readKnowledge() {
  if (await probeCloud()) {
    try {
      const { data, error } = await cloud.database.from('knowledge_rows').select('*');
      if (!error) {
        const map = {};
        (data || []).forEach((r) => { map[r.table_id] = r.rows_json || []; });
        return { map, source: 'cloud' };
      }
    } catch { /* 落到本地 */ }
  }
  return { map: { ...fileDb.knowledge }, source: 'file' };
}
async function writeKnowledge(tableId, rows) {
  fileDb.knowledge[tableId] = rows;
  saveFile();
  const payload = {
    table_id: tableId, rows_json: rows, updated_by: 'admin',
    updated_at: new Date().toISOString(), data_status: '示例',
  };
  if (await probeCloud()) {
    try {
      const { error } = await cloud.database.from('knowledge_rows').upsert([payload], { onConflict: 'table_id' });
      if (!error) return { ok: true, source: 'cloud' };
    } catch { /* ignore */ }
  }
  return { ok: true, source: 'file' };
}

/* ------------------------------------------------------------------ */
/* 业务：统计 / 筛选 / 记录规范化                                      */
/* ------------------------------------------------------------------ */
const DIM_KEYS = ['产品知识', '需求挖掘', '异议处理', '成交引导', '合规表达'];
function nowISO() { return new Date().toISOString(); }
function normalizeRecord(input) {
  const src = input || {};
  const created = src.created_at ? String(src.created_at) : nowISO();
  const dims = src.dimensions_json && typeof src.dimensions_json === 'object' ? src.dimensions_json : {};
  const reds = Array.isArray(src.red_lines_json) ? src.red_lines_json : [];
  const rid = String(src.record_id || '').trim() ||
    `H5-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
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
    dimensions_json: DIM_KEYS.reduce((acc, k) => { acc[k] = Number(dims[k] ?? 0) || 0; return acc; }, {}),
    red_lines_json: reds.map(String),
    passed: !!src.passed,
    report_json: src.report_json && typeof src.report_json === 'object' ? src.report_json : {},
    device_end: String(src.device_end || 'h5'),
    created_at: created,
    synced_at: nowISO(),
    data_status: String(src.data_status || '示例'),
  };
}
function filterRecords(rows, q) {
  const kw = String(q.q || '').trim().toLowerCase();
  return rows.filter((r) => {
    if (q.store && String(r.store_name || '').indexOf(String(q.store)) < 0 && String(r.store_id || '').indexOf(String(q.store)) < 0) return false;
    if (q.guide && String(r.guide_name || '').indexOf(String(q.guide)) < 0 && String(r.guide_id || '').indexOf(String(q.guide)) < 0) return false;
    if (q.persona && String(r.persona_id || '').indexOf(String(q.persona)) < 0) return false;
    if (q.scene && String(r.scene_id || '').indexOf(String(q.scene)) < 0) return false;
    if (q.passed === 'true' && !r.passed) return false;
    if (q.passed === 'false' && r.passed) return false;
    if (kw) {
      const hay = [r.record_id, r.guide_name, r.store_name, r.persona_id, r.scene_id].join(' ').toLowerCase();
      if (hay.indexOf(kw) < 0) return false;
    }
    return true;
  });
}
function buildStats(rows) {
  const total = rows.length;
  const passed = rows.filter((r) => r.passed).length;
  const redline = rows.filter((r) => (r.red_lines_json || []).length > 0).length;
  const avg = total ? Math.round(rows.reduce((a, r) => a + (Number(r.total_score) || 0), 0) / total) : 0;
  const dimAvg = DIM_KEYS.map((k) => total
    ? Math.round(rows.reduce((a, r) => a + (Number((r.dimensions_json || {})[k]) || 0), 0) / total)
    : 0);
  const groupBy = (key) => {
    const m = {};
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

/* ------------------------------------------------------------------ */
/* HTTP 层                                                            */
/* ------------------------------------------------------------------ */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json',
};
function send(res, status, body, extra = {}) {
  const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' && !body.startsWith('{') ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Content-Length': buf.length,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(buf);
}
const ok = (res, data, extras) => send(res, 200, { ok: true, ...data, ...extras });
const fail = (res, status, message) => send(res, status, { ok: false, message });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 2 * 1024 * 1024) { reject(new Error('请求体过大')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST)) {
    return send(res, 200, '<h1>前端尚未构建</h1><p>请先执行 <code>npm run build</code>，再启动本服务。</p>', { 'Content-Type': 'text/html; charset=utf-8' });
  }
  let rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  let file = path.join(DIST, rel);
  if (!file.startsWith(DIST)) return fail(res, 403, '非法路径');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html'); // SPA 回退
  const ext = path.extname(file).toLowerCase();
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const p = u.pathname;
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (!p.startsWith('/api/')) return serveStatic(req, res, p);

  try {
    const q = Object.fromEntries(u.searchParams.entries());
    const method = req.method || 'GET';

    if (p === '/api/health' && method === 'GET') {
      const linked = await probeCloud(true);
      return ok(res, {
        appId: APP_ID, source: linked ? 'cloud' : 'file', cloudLinked: linked,
        time: nowISO(), service: 'yadea-trainer-api', version: '2.0.0',
        message: linked ? '共享云数据库已连通（手机 H5 与电脑后台共用同一数据源）' : '云端暂不可达，已降级到本地持久层并会自动回补',
      });
    }

    if (p === '/api/stats' && method === 'GET') {
      const { rows, source } = await readRecords();
      return ok(res, { stats: buildStats(rows), source });
    }

    if (p === '/api/records' && method === 'GET') {
      const { rows, source } = await readRecords();
      const limit = Math.min(Number(q.limit) || 500, 1000);
      return ok(res, { rows: filterRecords(rows, q).slice(0, limit), total: rows.length, source });
    }

    if (p === '/api/records' && method === 'POST') {
      const body = await readBody(req);
      const record = normalizeRecord(body);
      const r = await writeRecord(record);
      return ok(res, { record, source: r.source, synced: r.source === 'cloud' });
    }

    const m = p.match(/^\/api\/records\/(.+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (method === 'GET') {
        const { rows, source } = await readRecords();
        const record = rows.find((r) => r.record_id === id);
        return record ? ok(res, { record, source }) : fail(res, 404, '记录不存在');
      }
      if (method === 'PUT') {
        const body = await readBody(req);
        const patch = {};
        ['store_id', 'store_name', 'guide_id', 'guide_name', 'persona_id', 'scene_id', 'data_status'].forEach((k) => {
          if (typeof body[k] === 'string') patch[k] = body[k];
        });
        if (typeof body.total_score === 'number') patch.total_score = body.total_score;
        if (typeof body.passed === 'boolean') patch.passed = body.passed;
        const r = await patchRecord(id, patch);
        return r.ok ? ok(res, { recordId: id, patch, source: r.source }) : fail(res, 404, '记录不存在');
      }
      if (method === 'DELETE') {
        const r = await removeRecord(id);
        return ok(res, { recordId: id, source: r.source });
      }
    }

    if (p === '/api/knowledge' && method === 'GET') {
      const { map, source } = await readKnowledge();
      return ok(res, { map, source, tables: Object.keys(map).length });
    }
    if (p === '/api/knowledge/bulk' && method === 'POST') {
      const body = await readBody(req);
      const tables = body.tables && typeof body.tables === 'object' ? body.tables : {};
      let last = 'file';
      for (const id of Object.keys(tables)) {
        if (Array.isArray(tables[id])) last = (await writeKnowledge(id, tables[id])).source;
      }
      return ok(res, { tables: Object.keys(tables).length, source: last });
    }
    const km = p.match(/^\/api\/knowledge\/([\w-]+)$/);
    if (km) {
      if (method === 'GET') {
        const { map, source } = await readKnowledge();
        return ok(res, { tableId: km[1], rows: map[km[1]] || [], source });
      }
      if (method === 'PUT') {
        const body = await readBody(req);
        const rows = Array.isArray(body.rows) ? body.rows : [];
        const r = await writeKnowledge(km[1], rows);
        return ok(res, { tableId: km[1], rows: rows.length, source: r.source });
      }
    }

    return fail(res, 404, `未知接口：${method} ${p}`);
  } catch (e) {
    return fail(res, 500, e instanceof Error ? e.message : String(e));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[雅迪陪练] 接口 + 前端服务已启动： http://127.0.0.1:${PORT}`);
  console.log(`[雅迪陪练] 手机 H5： http://<本机IP>:${PORT}/?view=mobile   电脑后台： /?view=admin`);
  console.log(`[雅迪陪练] 接口基址： /api   共享云应用： ${APP_ID}`);
  probeCloud(true).then((linked) => console.log(`[雅迪陪练] 共享云数据库：${linked ? '已连通' : '暂不可达（本地兜底已启用）'}`));
});
