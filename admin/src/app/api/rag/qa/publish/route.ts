/**
 * 问答对发布：把审核通过的问答对并入「导购QA」表。
 *
 * 合并规则：
 *  - 基线取云端已有 QA 行；云端为空时用随包终版数据，避免把原有 18 条示例话术冲掉。
 *  - 按「客户问题」去重（忽略标点空白），已存在的不重复写入。
 *  - 新行沿用 QA 编号规则，接在现有最大编号之后。
 * 写回云端后，导购端实时会话（voice-session）下一轮就能用这些问答对出题和判分。
 */
import { SCHEMA_QA } from '@/data/schema';
import { writeKnowledge } from '@/server/repo';
import { ragPairs } from '@/server/rag';
import { tableRows } from '@/server/voice-session';
import { ok, fail, preflight, readJson } from '@/server/http';
import type { Row } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

// 注意：不能用 \W 去标点 —— JS 里 \w 不含中文，会把所有中文问题都归一成空串，
// 导致任何新问题都被误判为「重复」。这里只去掉空白、标点和符号，保留中日韩文字。
const norm = (s: unknown) => String(s ?? '').replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();

function nextId(rows: Row[]): () => string {
  let max = 0;
  for (const r of rows) {
    const m = String(r.id || '').match(/(\d+)/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return () => `QA${String(++max).padStart(3, '0')}`;
}

export async function POST(req: Request) {
  try {
    const body = await readJson<{ ids?: string[] }>(req);
    const only = new Set((body.ids || []).filter(Boolean));

    const { pairs } = await ragPairs('已通过');
    const picked = only.size ? pairs.filter((p) => only.has(p.id)) : pairs;
    if (!picked.length) return fail(400, '没有「已通过」的问答对可发布');

    const existing = await tableRows('qa');
    const seen = new Set(existing.map((r) => norm(r.question)));
    const makeId = nextId(existing);
    // 云端老数据有的没填问题ID，补一个，否则表格主键为空、不好定位
    for (const r of existing) {
      if (!String(r.id || '').trim()) r.id = makeId();
    }
    const added: Row[] = [];
    let skipped = 0;

    for (const p of picked) {
      if (seen.has(norm(p.question))) { skipped++; continue; }
      seen.add(norm(p.question));
      const row: Row = {};
      for (const col of SCHEMA_QA.columns) row[col.key] = '';
      Object.assign(row, {
        id: makeId(),
        category: p.category || '',
        question: p.question || '',
        similar: p.similar || '',
        keywords: p.keywords || '',
        answer: p.answer || '',
        action: p.action || '',
        redline: p.redline || '',
        handoff: p.handoff || '否',
        ref: p.ref || '',
        updated: p.updated || new Date().toISOString().slice(0, 10),
        status: '文档生成·待门店确认',
      });
      added.push(row);
    }

    const merged = [...existing, ...added];
    const r = await writeKnowledge('qa', merged);
    return ok({
      added: added.length,
      skipped,
      total: merged.length,
      source: r.source,
      rows: merged,
      message: `新增 ${added.length} 条到导购QA${skipped ? `，${skipped} 条因问题重复跳过` : ''}，当前共 ${merged.length} 条`,
    });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
