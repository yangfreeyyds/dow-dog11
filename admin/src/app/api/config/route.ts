import { getGlobalRules, saveGlobalRules } from '@/server/config';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 全局规则：红线词典 / 否定豁免词 / 需求五问 / 通关线 / 难度档台词 / 压力追问 */
export async function GET() {
  try {
    const { rules, source } = await getGlobalRules();
    return ok({ rules, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ rules?: unknown }>(req);
    const { rules, source } = await saveGlobalRules(body.rules ?? body);
    return ok({ rules, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
