import { getCourses, saveCourses } from '@/server/learn';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 课程与章节配置（后台可配，云端下发） */
export async function GET() {
  try {
    const { courses, source } = await getCourses();
    return ok({ courses, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ courses?: unknown }>(req);
    const { courses, source } = await saveCourses(body.courses ?? body);
    return ok({ courses, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
