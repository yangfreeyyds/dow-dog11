import { ragPairs, ragGenerate, ragQaStatus } from '@/server/rag';
import { ok, fail, preflight, query, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET(req: Request) {
  try {
    const { status = 'all' } = query(req);
    const [pairs, st] = await Promise.all([ragPairs(status), ragQaStatus()]);
    return ok({
      pairs: pairs.pairs,
      total: st.total,
      counts: st.counts,
      stats: st.stats,
      task: st.task,
    });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  try {
    const body = await readJson<{ docIds?: string[]; perChunk?: number }>(req);
    const r = await ragGenerate(body.docIds || [], Number(body.perChunk) || 3);
    return ok({ message: r.message });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
