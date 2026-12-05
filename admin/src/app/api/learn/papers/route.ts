import { getPapers, savePapers } from '@/server/learn';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 试卷配置：抽题策略 / 权重 / 时长 / 及格线（后台可配） */
export async function GET() {
  try {
    const { papers, source } = await getPapers();
    return ok({ papers, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ papers?: unknown }>(req);
    const { papers, source } = await savePapers(body.papers ?? body);
    return ok({ papers, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
