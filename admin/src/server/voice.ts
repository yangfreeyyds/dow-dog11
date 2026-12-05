/**
 * 语音服务（服务端专用）
 *  - ASR：雅迪网关 qwen3-asr-flash（线上，OpenAI 兼容 chat/completions + input_audio）
 *  - TTS：本地 TTS 服务优先（Kokoro 82M），不可用时降级 edge-tts
 *
 * 混合架构：ASR/LLM 走线上，TTS 走本地。
 * 本地服务地址由 LOCAL_TTS_URL 指定，默认 http://127.0.0.1:9880。
 * 密钥只从服务端环境变量读，绝不进入客户端产物。
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const BASE = (process.env.YADEA_API_BASE || 'https://token.yadea.com.cn/v1').replace(/\/+$/, '');
const KEY = process.env.YADEA_API_KEY || '';
export const ASR_MODEL = process.env.YADEA_ASR_MODEL || 'qwen3-asr-flash';
export const CHAT_MODEL = process.env.YADEA_CHAT_MODEL || 'deepseek-v4-flash';
export const DEFAULT_VOICE = process.env.TTS_DEFAULT_VOICE || 'zf_001';

/** 本地 TTS 服务（local-tts/server.py）。设为 off 可强制走 edge-tts。 */
const LOCAL_TTS = process.env.LOCAL_TTS_URL || 'http://127.0.0.1:9880';
const LOCAL_TTS_ENABLED = LOCAL_TTS !== 'off';
/** 本地服务探测结果缓存，避免每次请求都打 /health */
let localAlive = { at: 0, ok: false };

export function voiceConfigured() { return !!KEY; }

/* ------------------------------ ASR（线上） ------------------------------ */
export async function asr(audioBase64: string, mime = 'audio/wav'): Promise<{ text: string; model: string; ms: number }> {
  if (!KEY) throw new Error('服务端未配置 YADEA_API_KEY，无法调用语音识别');
  if (!audioBase64) throw new Error('缺少音频数据');
  const dataUrl = audioBase64.startsWith('data:') ? audioBase64 : `data:${mime};base64,${audioBase64}`;
  const t0 = Date.now();
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: ASR_MODEL,
      messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: dataUrl } }] }],
    }),
    signal: AbortSignal.timeout(30000),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error(`语音识别失败（HTTP ${res.status}）：${raw.slice(0, 200)}`);
  let text = '';
  try { text = String(JSON.parse(raw)?.choices?.[0]?.message?.content ?? ''); } catch { text = ''; }
  return { text: text.trim(), model: ASR_MODEL, ms: Date.now() - t0 };
}

/* ------------------------------ TTS（本地优先） ------------------------------ */
const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// 同一句台词重复合成很常见（开场白、追问），内存缓存避免重复建连
const ttsCache = new Map<string, Buffer>();
const TTS_CACHE_MAX = 60;

/** 探测本地 TTS 是否在线（5 秒内复用上次结果） */
async function probeLocal(): Promise<boolean> {
  if (!LOCAL_TTS_ENABLED) return false;
  if (Date.now() - localAlive.at < 5000) return localAlive.ok;
  try {
    const res = await fetch(`${LOCAL_TTS}/health`, { signal: AbortSignal.timeout(1500) });
    localAlive = { at: Date.now(), ok: res.ok };
  } catch {
    localAlive = { at: Date.now(), ok: false };
  }
  return localAlive.ok;
}

/** 走本地 TTS 服务合成，返回 WAV */
async function ttsLocal(text: string, voice: string, speed: number): Promise<Buffer> {
  const res = await fetch(`${LOCAL_TTS}/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, engine: 'kokoro', speed }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    let msg = `本地 TTS 失败（HTTP ${res.status}）`;
    try { msg = String((await res.json()).detail || msg); } catch { /* 非 JSON */ }
    throw new Error(msg);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** 走 edge-tts 云端合成，返回 MP3 */
async function ttsEdge(text: string, voice: string, rate: string): Promise<Buffer> {
  const client = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 20000 });
  try {
    await client.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = client.toStream(escapeXml(text), { rate });
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      audioStream.on('close', () => resolve());
      audioStream.on('end', () => resolve());
      audioStream.on('error', (e: Error) => reject(e));
    });
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error('语音合成返回空音频');
    return buf;
  } finally {
    try { client.close(); } catch { /* ignore */ }
  }
}

/**
 * 合成语音。返回 { buffer, mime, engine }。
 * 本地优先，失败静默降级到 edge-tts，保证陪练过程中不断音。
 */
export async function tts(
  text: string,
  opts: { voice?: string; rate?: string; speed?: number } = {},
): Promise<{ buffer: Buffer; mime: string; engine: 'local' | 'edge' }> {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('缺少要合成的文本');
  if (clean.length > 400) throw new Error('单次合成文本过长（上限 400 字）');

  const voice = opts.voice || DEFAULT_VOICE;
  const speed = opts.speed ?? 1.0;
  const rateStr = opts.rate || `${Math.round((speed - 1) * 100) >= 0 ? '+' : ''}${Math.round((speed - 1) * 100)}%`;
  const cacheKey = `${voice}|${speed}|${clean}`;
  const hit = ttsCache.get(cacheKey);
  if (hit) return { buffer: hit, mime: mimeOf(hit), engine: 'edge' };

  let buffer: Buffer | null = null;
  let engine: 'local' | 'edge' = 'local';

  if (await probeLocal()) {
    try {
      buffer = await ttsLocal(clean, voice, speed);
    } catch (e) {
      console.warn('[tts] 本地服务失败，降级 edge-tts：', e instanceof Error ? e.message : e);
      buffer = null;
    }
  }

  if (!buffer) {
    engine = 'edge';
    // 本地音色编号在 edge 上没有对应，换成默认音色
    const edgeVoice = voice.startsWith('zh-CN-') ? voice : 'zh-CN-XiaoxiaoNeural';
    buffer = await ttsEdge(clean, edgeVoice, rateStr);
  }

  if (ttsCache.size >= TTS_CACHE_MAX) {
    const first = ttsCache.keys().next().value;
    if (first) ttsCache.delete(first);
  }
  ttsCache.set(cacheKey, buffer);
  return { buffer, mime: mimeOf(buffer), engine };
}

/** 按文件头推断音频 MIME（本地返回 WAV，edge 返回 MP3） */
function mimeOf(buf: Buffer): string {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF') return 'audio/wav';
  return 'audio/mpeg';
}

/** 本地 TTS 服务状态（供 /health 展示） */
export async function localTtsHealth(): Promise<{ ok: boolean; url: string; engines?: unknown }> {
  if (!LOCAL_TTS_ENABLED) return { ok: false, url: 'disabled' };
  try {
    const res = await fetch(`${LOCAL_TTS}/health`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return { ok: false, url: LOCAL_TTS };
    const d = await res.json();
    return { ok: true, url: LOCAL_TTS, engines: d.engines };
  } catch {
    return { ok: false, url: LOCAL_TTS };
  }
}

/** 可选中文音色（本地 Kokoro 主推 + edge 兜底） */
export const ZH_VOICES = [
  // 本地 Kokoro（100 个音色中的精选，覆盖不同年龄与性别）
  { id: 'zf_001', label: '小雅（女·标准）', engine: 'local' },
  { id: 'zf_002', label: '女声 002（女·亲和）', engine: 'local' },
  { id: 'zf_003', label: '女声 003（女·清亮）', engine: 'local' },
  { id: 'zf_005', label: '女声 005（女·沉稳）', engine: 'local' },
  { id: 'zm_009', label: '男声 009（男·标准）', engine: 'local' },
  { id: 'zm_010', label: '男声 010（男·浑厚）', engine: 'local' },
  { id: 'zm_012', label: '男声 012（男·低沉）', engine: 'local' },
  { id: 'zm_015', label: '男声 015（男·清朗）', engine: 'local' },
  // 云端兜底
  { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓（女·云端）', engine: 'edge' },
  { id: 'zh-CN-YunxiNeural', label: '云希（男·云端）', engine: 'edge' },
];