import { getQuestions, saveQuestions } from '@/server/learn';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 题库配置（后台可配） */
export async function GET() {
  try {
    const { questions, source } = await getQuestions();
    return ok({ questions, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ questions?: unknown }>(req);
    const { questions, source } = await saveQuestions(body.questions ?? body);
    return ok({ questions, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
