import { readRecords, writeRecord, normalizeRecord, filterRecords } from '@/server/repo';
import { ok, fail, preflight, readJson, query } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET(req: Request) {
  try {
    const q = query(req);
    const { rows, source } = await readRecords();
    const limit = Math.min(Number(q.limit) || 500, 1000);
    return ok({ rows: filterRecords(rows, q).slice(0, limit), total: rows.length, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const record = normalizeRecord(body);
    const r = await writeRecord(record);
    return ok({ record, source: r.source, synced: r.source === 'cloud' });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
