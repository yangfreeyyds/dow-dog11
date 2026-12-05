import type { Row, TableSchema } from '../types';

export const stripBOM = (s: string): string => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/** 标准 CSV 解析：支持 UTF-8 BOM、引号内逗号/换行、双写引号转义 */
export function parseCSV(text: string): string[][] {
  const src = stripBOM(text || '');
  const out: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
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

const norm = (s: string) => stripBOM(s || '').trim().replace(/\s+/g, '');

export interface ImportResult {
  rows: Row[];
  warnings: string[];
}

/**
 * 容错导入：缺列、错列、空文件、相似问法分号分隔、中文乱码均不丢数据。
 * 未识别的表头会作为附加列保留；多列映射到同一字段时用「 / 」拼接。
 */
export function rowsFromCSV(text: string, schema: TableSchema, defaultStatus = ''): ImportResult {
  const warnings: string[] = [];
  const raw = stripBOM(text || '');
  if (!raw.trim()) return { rows: [], warnings: ['文件为空或只有空白，已按空表处理'] };
  if (raw.includes('\ufffd')) warnings.push('检测到替换字符（\ufffd），疑似中文乱码，请把 CSV 另存为 UTF-8-SIG 后重新导入');

  const matrix = parseCSV(raw);
  if (matrix.length === 0) return { rows: [], warnings: [...warnings, '未解析到任何数据行'] };
  const headers = matrix[0].map(norm);
  const keyOf = (h: string): string | null => {
    for (const col of schema.columns) {
      if (norm(col.label) === h || norm(col.key) === h) return col.key;
      if ((col.aliases || []).some((a) => norm(a) === h)) return col.key;
    }
    return null;
  };

  const mapping = headers.map(keyOf);
  const unknown = headers.filter((h, i) => mapping[i] === null);
  if (unknown.length) warnings.push(`未识别的列已保留为附加字段：${unknown.join('、')}`);
  const missing = schema.columns.filter((col) => !mapping.includes(col.key) && col.key !== 'status');
  if (missing.length) warnings.push(`缺失 ${missing.length} 列已自动补空：${missing.map((m) => m.label).join('、')}`);

  const pkPrefix: Record<string, string> = {
    vehicles: 'CL', qa: 'QA', personas: 'P', scenes: 'S', pressures: 'PT',
    scoreRules: 'PS', records: 'R', storeInfo: 'SI',
  };
  const prefix = pkPrefix[schema.id] || 'X';
  const rows: Row[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const cells = matrix[r];
    const row: Row = {};
    schema.columns.forEach((col) => (row[col.key] = ''));
    headers.forEach((h, i) => {
      const value = (cells[i] ?? '').trim();
      const key = mapping[i] || `__extra_${i}_${h}`;
      row[key] = row[key] ? `${row[key]} / ${value}` : value;
    });
    if (Object.values(row).every((v) => !v)) continue;
    if (!row[schema.pk]) row[schema.pk] = `${prefix}${String(rows.length + 1).padStart(3, '0')}`;
    if (!row.status) row.status = defaultStatus;
    rows.push(row);
  }
  if (rows.length === 0) warnings.push('只有表头、没有数据行，已按空表处理');
  return { rows, warnings };
}

const esc = (v: string) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 导出为 UTF-8-SIG 的中文表头 CSV（Excel 直接打开不乱码） */
export function toCSV(rows: Row[], schema: TableSchema): string {
  const extraKeys = Array.from(
    new Set(rows.flatMap((r) => Object.keys(r).filter((k) => k.startsWith('__extra_')))),
  );
  const cols = [...schema.columns.map((c) => ({ key: c.key, label: c.label })),
    ...extraKeys.map((k) => ({ key: k, label: k.replace(/^__extra_\d+_/, '') }))];
  const head = cols.map((c) => esc(c.label)).join(',');
  const body = rows.map((r) => cols.map((c) => esc(r[c.key] ?? '')).join(',')).join('\r\n');
  return `\uFEFF${head}\r\n${body}${body ? '\r\n' : ''}`;
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
