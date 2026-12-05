import { writeKnowledge } from '@/server/repo';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function POST(req: Request) {
  try {
    const body = await readJson<{ tables?: Record<string, unknown[]> }>(req);
    const tables = body.tables && typeof body.tables === 'object' ? body.tables : {};
    let last: 'cloud' | 'file' = 'file';
    for (const id of Object.keys(tables)) {
      if (Array.isArray(tables[id])) last = (await writeKnowledge(id, tables[id])).source;
    }
    return ok({ tables: Object.keys(tables).length, source: last });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
