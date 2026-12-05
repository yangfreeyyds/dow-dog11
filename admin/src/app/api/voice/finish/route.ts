/**
 * 结束实时语音会话：本地确定性引擎评分 → 写入共享成绩库。
 *
 * POST { sessionId, guideName, storeName, guideId?, storeId? }
 * → { report, record, synced, source }
 */
import { ok, fail, preflight, readJson } from '@/server/http';
import { getVoiceSession, finishVoiceSession } from '@/server/voice-session';
import { writeRecord, normalizeRecord } from '@/server/repo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

interface FinishBody {
  sessionId?: string;
  guideName?: string;
  storeName?: string;
  guideId?: string;
  storeId?: string;
}

export async function POST(req: Request) {
  try {
    const body = await readJson<FinishBody>(req);
    const session = body.sessionId ? getVoiceSession(body.sessionId) : undefined;
    if (!session) return fail(404, '会话不存在或已结束');

    const learner = String(body.guideName || '待补充');
    const store = String(body.storeName || '待补充');
    const report = finishVoiceSession(session, learner, store);

    const dims: Record<string, number> = {};
    for (const d of report.dimensions || []) dims[d.key] = Number(d.score) || 0;

    const record = normalizeRecord({
      record_id: `VOICE-${session.id}`,
      store_id: String(body.storeId || '待补充'),
      store_name: store,
      guide_id: String(body.guideId || '待补充'),
      guide_name: learner,
      persona_id: session.persona.id,
      scene_id: session.scene.id,
      difficulty: session.difficulty,
      turns: report.meta?.turns ?? session.state.turn,
      total_score: report.totalScore,
      dimensions_json: dims,
      red_lines_json: report.redLines || [],
      passed: !!report.passed,
      report_json: report as unknown as Record<string, unknown>,
      device_end: 'uniapp-voice',
      data_status: '示例',
    });
    const r = await writeRecord(record);

    return ok({ report, record, synced: r.source === 'cloud', source: r.source });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
