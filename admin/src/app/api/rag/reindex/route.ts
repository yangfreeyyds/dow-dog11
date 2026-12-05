import { ragReindex } from '@/server/rag';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 重建向量索引：把知识库（云端优先 + 种子）重新导出并入库 */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ only?: string; reset?: boolean }>(req);
    const r = await ragReindex({ only: body.only || undefined, reset: !!body.reset });
    return ok({ message: r.message });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
