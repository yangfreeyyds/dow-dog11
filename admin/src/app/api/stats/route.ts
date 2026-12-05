import { readRecords, buildStats } from '@/server/repo';
import { ok, fail, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET() {
  try {
    const { rows, source } = await readRecords();
    return ok({ stats: buildStats(rows), source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
