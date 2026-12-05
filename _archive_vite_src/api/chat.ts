import type { Settings } from '../types';

export interface LlmMessage { role: 'system' | 'user' | 'assistant'; content: string; }

/**
 * 大模型对话接口预留。
 * 本地模式（默认）返回 null，由 mock/customerEngine 用规则模拟顾客，无密钥也能演示。
 * 接口模式走 OpenAI 兼容 /chat/completions；任何失败都返回 null 自动回退本地模拟。
 * Key 只从 localStorage 读，绝不写入代码、配置或打包产物。
 */
export async function llmChat(messages: LlmMessage[], settings: Settings): Promise<string | null> {
  if (settings.dataMode !== 'api' || !settings.baseUrl.trim()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${settings.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(settings.apiKey ? { Authorization: `Bearer ${settings.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: settings.model || 'deepseek-chat',
        messages,
        temperature: 0.7,
        max_tokens: 160,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
