/**
 * 知识库导出：把管理后台的知识表（种子数据 + 云端 knowledge_rows 覆盖）以及根目录的
 * 补充 CSV，统一导出成 rag/knowledge.json，供 RAG-Anything 切块入库。
 *
 * 为什么需要这一步：知识表在浏览器 localStorage 与云端 rows_json 里，结构是
 * Record<tableId, Row[]>；RAG 引擎在 Python 侧，需要一份稳定的、带中文标签的快照。
 *
 * 用法：node rag/export_knowledge.mjs [--out rag/knowledge.json] [--no-cloud]
 * 依赖：读取 admin/src/data/{schema,seed}.ts —— 这里用正则抽取 CSV 字面量与 EXTRA_ROWS，
 *       避免为导出引入 tsx/ts-node 依赖。字段标签来自 admin/src/data/schema.ts。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ADMIN = path.join(ROOT, 'admin');

const args = process.argv.slice(2);
const outArg = args.indexOf('--out');
const OUT = outArg >= 0 ? path.resolve(args[outArg + 1]) : path.join(HERE, 'knowledge.json');
const USE_CLOUD = !args.includes('--no-cloud');

/* ------------------------------ CSV 解析 ------------------------------ */
function stripBOM(s) { return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }

function parseCSV(text) {
  const src = stripBOM(text || '');
  const out = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v.trim() !== '')) out.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) out.push(row);
  return out;
}

const norm = (s) => stripBOM(s || '').trim().replace(/\s+/g, '');

/* ------------------------------ 读 schema ------------------------------ */
/** 从 schema.ts 抽出每张表的 { id, name, pk, columns:[{key,label,aliases}] } */
function loadSchemas() {
  const src = fs.readFileSync(path.join(ADMIN, 'src/data/schema.ts'), 'utf8');
  const schemas = [];
  const re = /export const (SCHEMA_[A-Z_]+): TableSchema = \{([\s\S]*?)\n\};/g;
  let m;
  while ((m = re.exec(src))) {
    const body = m[2];
    const id = /id:\s*'([^']+)'/.exec(body)?.[1];
    const name = /name:\s*'([^']+)'/.exec(body)?.[1];
    const pk = /pk:\s*'([^']+)'/.exec(body)?.[1];
    const note = /note:\s*'([^']*)'/.exec(body)?.[1] || '';
    if (!id) continue;
    const columns = [];
    const colRe = /c\(\s*'([^']+)'\s*,\s*'([^']+)'(?:\s*,\s*\[([^\]]*)\])?/g;
    let c;
    while ((c = colRe.exec(body))) {
      columns.push({
        key: c[1],
        label: c[2],
        aliases: c[3] ? c[3].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean) : [],
      });
    }
    // statusCol() 是函数调用形式，单独补一列
    if (/statusCol\(\)/.test(body)) columns.push({ key: 'status', label: '数据状态', aliases: ['数据状态'] });
    schemas.push({ id, name, pk, note, columns });
  }
  return schemas;
}

/* ------------------------------ 读 seed ------------------------------ */
/** 抽出 SEED_CSV 中每张表的内嵌 CSV 原文（模板字符串） */
function loadSeedCSV() {
  const src = fs.readFileSync(path.join(ADMIN, 'src/data/seed.ts'), 'utf8');
  const start = src.indexOf('export const SEED_CSV');
  const end = src.indexOf('export const EXTRA_ROWS');
  const block = src.slice(start, end < 0 ? undefined : end);
  const map = {};
  const re = /(\w+):\s*`([\s\S]*?)`,?\n(?=\s*(?:\w+:|};))/g;
  let m;
  while ((m = re.exec(block))) map[m[1]] = m[2];
  return map;
}

/** 抽出 EXTRA_ROWS（纯对象字面量），用 JSON 安全的方式解析 */
function loadExtraRows() {
  const src = fs.readFileSync(path.join(ADMIN, 'src/data/seed.ts'), 'utf8');
  const start = src.indexOf('export const EXTRA_ROWS');
  if (start < 0) return {};
  const open = src.indexOf('{', start);
  let depth = 0, i = open;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) break; }
  }
  const body = src.slice(open, i + 1);
  // 对象字面量里的键都是裸标识符，键加引号后即可 JSON.parse；值里只有单引号字符串
  const jsonish = body
    .replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":')
    .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, s) => JSON.stringify(s.replace(/\\'/g, "'")))
    .replace(/,(\s*[}\]])/g, '$1');
  try { return JSON.parse(jsonish); } catch (e) {
    console.warn('[warn] EXTRA_ROWS 解析失败，已跳过：', e.message);
    return {};
  }
}

/** CSV 原文 → 按 schema 归一化的行（与 admin/src/storage/csv.ts 的 rowsFromCSV 同口径） */
function rowsFromCSV(text, schema, defaultStatus = '') {
  if (!text || !text.trim()) return [];
  const matrix = parseCSV(text);
  if (!matrix.length) return [];
  const headers = matrix[0].map(norm);
  const keyOf = (h) => {
    for (const col of schema.columns) {
      if (norm(col.label) === h || norm(col.key) === h) return col.key;
      if ((col.aliases || []).some((a) => norm(a) === h)) return col.key;
    }
    return null;
  };
  const mapping = headers.map(keyOf);
  const prefix = { vehicles: 'CL', qa: 'QA', personas: 'P', scenes: 'S', pressures: 'PT', scoreRules: 'PS', records: 'R', storeInfo: 'SI' }[schema.id] || 'X';
  const rows = [];
  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    const row = {};
    schema.columns.forEach((col) => { row[col.key] = ''; });
    headers.forEach((h, idx) => {
      const value = (cells[idx] ?? '').trim();
      const key = mapping[idx] || `__extra_${idx}_${h}`;
      row[key] = row[key] ? `${row[key]} / ${value}` : value;
    });
    if (Object.values(row).every((v) => !v)) continue;
    if (!row[schema.pk]) row[schema.pk] = `${prefix}${String(rows.length + 1).padStart(3, '0')}`;
    if (!row.status) row.status = defaultStatus;
    rows.push(row);
  }
  return rows;
}

/* ------------------------------ 云端覆盖 ------------------------------ */
/** 依次从进程环境、admin/.env.local 读键（不覆盖已有值） */
function envFromAdminFile() {
  const p = path.join(ADMIN, '.env.local');
  if (!fs.existsSync(p)) return;
  fs.readFileSync(p, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = /^\s*([A-Za-z_][\w]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || m[1].startsWith('#')) return;
    const v = m[2].replace(/^["']|["']$/g, '');
    if (!(m[1] in process.env)) process.env[m[1]] = v;
  });
}

async function loadCloudKnowledge() {
  if (!USE_CLOUD) return null;
  envFromAdminFile();
  const base = process.env.WB_ENDPOINT || 'https://mp-api.app.workbuddy.host';
  const appId = process.env.WB_APP_ID || 'wbapp_waJR5D091g1xJ5SpGVI46X';
  const pk = process.env.WB_PUBLISHABLE_KEY || '';
  if (!pk) { console.warn('[warn] 未找到 WB_PUBLISHABLE_KEY（进程环境与 admin/.env.local 都没有），跳过云端读取'); return null; }
  try {
    const sdkEntry = path.join(ADMIN, 'node_modules/@tencent-ai/workbuddy-cloud-sdk/lib/index.js');
    const mod = await import(pathToFileURL(sdkEntry).href);
    const cloud = mod.createWorkBuddyCloud({ endpoint: base, publishableKey: pk });
    const { data, error } = await cloud.database.from('knowledge_rows').select('*');
    if (error) throw new Error(String(error.message || error));
    const map = {};
    (data || []).forEach((r) => { map[String(r.table_id)] = r.rows_json || []; });
    return { map, appId };
  } catch (e) {
    console.warn('[warn] 云端知识库读取失败，改用本地种子数据：', e.message);
    return null;
  }
}

/* ------------------------------ 根目录补充 CSV ------------------------------ */
function loadRootCsv(name) {
  const p = path.join(ROOT, name);
  if (!fs.existsSync(p)) return null;
  return parseCSV(fs.readFileSync(p, 'utf8'));
}

/** 通用 CSV → 行对象（保留原始中文表头） */
function csvToObjects(matrix) {
  if (!matrix || matrix.length < 2) return [];
  const headers = matrix[0].map((h) => h.trim());
  return matrix.slice(1).map((cells) => {
    const o = {};
    headers.forEach((h, i) => { o[h] = (cells[i] ?? '').trim(); });
    return o;
  }).filter((o) => Object.values(o).some((v) => v));
}

/* ------------------------------ 主流程 ------------------------------ */
const schemas = loadSchemas();
const seedCsv = loadSeedCSV();
const extraRows = loadExtraRows();
const SEED_STATUS = { personas: '终版内容', scenes: '终版内容', pressures: '终版内容', qa: '示例（需替换）', vehicles: '示例（空表占位）', scoreRules: '终版内容', storeInfo: '示例', records: '' };

const cloud = await loadCloudKnowledge();

const tables = [];
for (const schema of schemas) {
  if (schema.id === 'records') continue;          // 训练成绩是运行时数据，不进知识库
  let rows = [...rowsFromCSV(seedCsv[schema.id], schema, SEED_STATUS[schema.id] || ''), ...(extraRows[schema.id] || [])];
  let source = 'seed';
  if (cloud && Array.isArray(cloud.map[schema.id]) && cloud.map[schema.id].length) {
    rows = cloud.map[schema.id];                  // 云端有值则以云端为准（门店在后台改过）
    source = 'cloud';
  }
  tables.push({ id: schema.id, name: schema.name, note: schema.note, pk: schema.pk, columns: schema.columns, source, rows });
}

// 根目录三张补充表：通用常识（联网待复核）、评分补块（待门店确认）、门店资料位（占位）
const supplements = [
  { id: 'generalKnowledge', name: '通用常识（联网待人工复核）', file: '通用常识_联网待复核.csv',
    note: '政府/市场监管口径，仅作背景，不得作为对客标准答案' },
  { id: 'scoreSupplement', name: '评分标准补块（待门店确认）', file: '评分标准_补块_待门店确认.csv',
    note: '通关/重练/红线默认阈值，待门店确认' },
  { id: 'storeSlots', name: '门店资料位（8 类占位）', file: '门店资料位_8类占位.csv',
    note: '全部待门店确认，禁止编造雅迪专属数字' },
].map((s) => {
  const matrix = loadRootCsv(s.file);
  const objs = csvToObjects(matrix);
  return {
    id: s.id, name: s.name, note: s.note, pk: null, source: 'csv',
    columns: matrix && matrix[0] ? matrix[0].map((h, i) => ({ key: `c${i}`, label: h.trim(), aliases: [] })) : [],
    rows: objs,
  };
}).filter((s) => s.rows.length);

const payload = {
  generatedAt: new Date().toISOString(),
  appId: cloud?.appId || process.env.WB_APP_ID || 'wbapp_waJR5D091g1xJ5SpGVI46X',
  cloudLinked: !!cloud,
  tables: [...tables, ...supplements],
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2), 'utf8');

const total = payload.tables.reduce((a, t) => a + t.rows.length, 0);
console.log(`[export] ${OUT}`);
console.log(`[export] 云端知识库：${payload.cloudLinked ? '已连通，优先采用云端行' : '未读取，使用本地种子数据'}`);
payload.tables.forEach((t) => console.log(`  - ${t.id.padEnd(18)} ${String(t.rows.length).padStart(3)} 行  来源=${t.source}  ${t.name}`));
console.log(`[export] 合计 ${payload.tables.length} 张表 / ${total} 行`);
