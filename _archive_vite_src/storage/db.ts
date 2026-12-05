import type { Row, Settings, Report } from '../types';
import { KEY_TABLES, KEY_SETTINGS, KEY_LAST_REPORT, DATA_MODE, DEFAULT_LLM_BASE_URL } from '../config';
import { SCHEMAS, getSchema } from '../data/schema';
import { SEED_CSV, EXTRA_ROWS, SEED_STATUS, TABLE_IDS } from '../data/seed';
import { rowsFromCSV, toCSV } from './csv';

export type Tables = Record<string, Row[]>;

function buildSeed(): Tables {
  const t: Tables = {};
  for (const schema of SCHEMAS) {
    const csv = SEED_CSV[schema.id];
    const base = csv ? rowsFromCSV(csv, schema, SEED_STATUS[schema.id] || '').rows : [];
    t[schema.id] = [...base, ...(EXTRA_ROWS[schema.id] || [])];
  }
  return t;
}

const read = (key: string): string | null => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const write = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* 隐私模式下静默降级 */ }
};

export function loadTables(): Tables {
  const raw = read(KEY_TABLES);
  if (!raw) {
    const seed = buildSeed();
    saveTables(seed);
    return seed;
  }
  try {
    const parsed = JSON.parse(raw) as Tables;
    const merged = buildSeed();
    for (const id of TABLE_IDS) if (Array.isArray(parsed[id])) merged[id] = parsed[id];
    return merged;
  } catch {
    const seed = buildSeed();
    saveTables(seed);
    return seed;
  }
}

export function saveTables(t: Tables) { write(KEY_TABLES, JSON.stringify(t)); }
export function saveTable(id: string, rows: Row[]) {
  const t = loadTables(); t[id] = rows; saveTables(t);
}
export function getTable(id: string): Row[] { return loadTables()[id] || []; }

export function defaultSettings(): Settings {
  return { learner: '', store: '', dataMode: DATA_MODE, baseUrl: DEFAULT_LLM_BASE_URL, model: '', apiKey: '' };
}
export function loadSettings(): Settings {
  const raw = read(KEY_SETTINGS);
  if (!raw) return defaultSettings();
  try { return { ...defaultSettings(), ...(JSON.parse(raw) as Partial<Settings>) }; }
  catch { return defaultSettings(); }
}
export function saveSettings(s: Settings) { write(KEY_SETTINGS, JSON.stringify(s)); }

export function saveLastReport(r: Report) { write(KEY_LAST_REPORT, JSON.stringify(r)); }
export function loadLastReport(): Report | null {
  const raw = read(KEY_LAST_REPORT);
  if (!raw) return null;
  try { return JSON.parse(raw) as Report; } catch { return null; }
}

export function appendRecord(record: Row) {
  const t = loadTables();
  t.records = [record, ...(t.records || [])];
  saveTables(t);
}

export function exportTableCSV(id: string, rows?: Row[]): string {
  return toCSV(rows || getTable(id), getSchema(id));
}

export function resetAll() {
  try { localStorage.removeItem(KEY_TABLES); localStorage.removeItem(KEY_LAST_REPORT); } catch { /* noop */ }
  const seed = buildSeed();
  saveTables(seed);
  return seed;
}
