import { chatCompletion, rewriteCustomerLine, type ChatMsg } from '@/server/llm';
import { ok, fail, preflight, readJson } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

interface ChatBody {
  messages?: ChatMsg[];
  persona?: Record<string, string>;
  scene?: Record<string, string>;
  difficulty?: number;
  kind?: string;
  directive?: string;
  guideText?: string;
  history?: { role: string; text: string }[];
}

/**
 * POST 两种模式：
 *  1) { messages } —— 透传 OpenAI 兼容对话（管理后台演示模式）
 *  2) { directive, persona, scene, ... } —— 把脚本台词改写成人设口吻（导购端实时对话）
 */
export async function POST(req: Request) {
  try {
    const body = await readJson<ChatBody>(req);
    if (Array.isArray(body.messages) && body.messages.length) {
      const r = await chatCompletion(body.messages);
      if (!r.text) return fail(502, '对话模型返回空内容');
      return ok({ reply: r.text, source: 'llm', model: r.model, ms: r.ms });
    }
    if (!body.directive) return fail(400, '缺少 messages 或 directive');
    const r = await rewriteCustomerLine({
      persona: body.persona, scene: body.scene, difficulty: body.difficulty,
      kind: body.kind, directive: body.directive, guideText: body.guideText, history: body.history,
    });
    return ok({ reply: r.reply, kind: body.kind || 'normal', source: r.source, ms: r.ms });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
