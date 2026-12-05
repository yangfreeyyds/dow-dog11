import { ragHealth } from '@/server/rag';
import { ok, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

/** 语义检索引擎状态：模型、维度、索引规模；未启动时返回 ready=false 与提示，不算错误 */
export async function GET() {
  const h = await ragHealth();
  return ok({ rag: h });
}
