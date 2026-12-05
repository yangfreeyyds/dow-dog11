import type { Settings } from '../types';
import { api } from './client';

export interface LlmMessage { role: 'system' | 'user' | 'assistant'; content: string }

/**
 * 大模型对话：统一走服务端 /api/chat（雅迪网关，密钥只在服务端）。
 * 任何失败都返回 null，由 mock/customerEngine 用规则模拟顾客，无密钥也能演示。
 * settings 参数保留仅为兼容旧调用签名，前端不再需要填 BaseURL / Key。
 */
export async function llmChat(messages: LlmMessage[], _settings?: Settings): Promise<string | null> {
  try {
    const r = await api.chat({ messages });
    return r.reply && r.reply.trim() ? r.reply.trim() : null;
  } catch {
    return null;
  }
}
