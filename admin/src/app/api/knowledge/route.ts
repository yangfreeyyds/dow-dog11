import { readKnowledge } from '@/server/repo';
import { ok, fail, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET() {
  try {
    const { map, source } = await readKnowledge();
    return ok({ map, source, tables: Object.keys(map).length });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
