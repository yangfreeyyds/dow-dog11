import { getSceneConfigs, saveSceneConfigs } from '@/server/config';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 场景配置列表：基础信息 / 开场白分档 / 必经环节 / 异议池 / 绑定 / 评分口径 */
export async function GET() {
  try {
    const { scenes, source } = await getSceneConfigs();
    return ok({ scenes, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request) {
  try {
    const body = await readJson<{ scenes?: unknown }>(req);
    const { scenes, source } = await saveSceneConfigs(body.scenes ?? body);
    return ok({ scenes, source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
