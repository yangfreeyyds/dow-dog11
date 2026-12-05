/** 统一响应工具：JSON + CORS（导购端 H5 与后台同源或跨域都可调） */
export const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });
}
export const ok = (data: Record<string, unknown> = {}) => json({ ok: true, ...data });
export const fail = (status: number, message: string) => json({ ok: false, message }, status);
export const preflight = () => new Response(null, { status: 204, headers: CORS });

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 12 * 1024 * 1024): Promise<T> {
  const raw = await req.text();
  if (!raw) return {} as T;
  if (raw.length > maxBytes) throw new Error('请求体过大');
  try { return JSON.parse(raw) as T; } catch { throw new Error('请求体不是合法 JSON'); }
}

export function query(req: Request): Record<string, string> {
  const u = new URL(req.url);
  return Object.fromEntries(u.searchParams.entries());
}
