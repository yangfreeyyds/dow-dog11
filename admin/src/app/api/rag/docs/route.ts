import { ragDocs, ragParse } from '@/server/rag';
import { ok, fail, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

export async function GET() {
  try {
    const r = await ragDocs();
    return ok({ docs: r.docs, docsDir: r.docsDir, task: r.task });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}

export async function POST() {
  try {
    const r = await ragParse();
    return ok({ message: r.message });
  } catch (e) {
    return fail(502, e instanceof Error ? e.message : String(e));
  }
}
