import { readKnowledge, writeKnowledge } from '@/server/repo';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

type Ctx = { params: { tableId: string } };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { map, source } = await readKnowledge();
    return ok({ tableId: params.tableId, rows: map[params.tableId] || [], source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const body = await readJson<{ rows?: unknown[] }>(req);
    const rows = Array.isArray(body.rows) ? body.rows : [];
    const r = await writeKnowledge(params.tableId, rows);
    return ok({ tableId: params.tableId, rows: rows.length, source: r.source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
