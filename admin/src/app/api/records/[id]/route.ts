import { readRecords, patchRecord, removeRecord } from '@/server/repo';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

type Ctx = { params: { id: string } };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const id = decodeURIComponent(params.id);
    const { rows, source } = await readRecords();
    const record = rows.find((r) => r.record_id === id);
    return record ? ok({ record, source }) : fail(404, '记录不存在');
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const id = decodeURIComponent(params.id);
    const body = await readJson<Record<string, unknown>>(req);
    const patch: Record<string, unknown> = {};
    ['store_id', 'store_name', 'guide_id', 'guide_name', 'persona_id', 'scene_id', 'data_status'].forEach((k) => {
      if (typeof body[k] === 'string') patch[k] = body[k];
    });
    if (typeof body.total_score === 'number') patch.total_score = body.total_score;
    if (typeof body.passed === 'boolean') patch.passed = body.passed;
    const r = await patchRecord(id, patch);
    return r.ok ? ok({ recordId: id, patch, source: r.source }) : fail(404, '记录不存在');
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const id = decodeURIComponent(params.id);
    const r = await removeRecord(id);
    return ok({ recordId: id, source: r.source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
