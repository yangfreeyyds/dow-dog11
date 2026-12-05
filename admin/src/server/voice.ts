/**
 * 语音服务（服务端专用）
 *  - ASR：雅迪网关 qwen3-asr-flash（OpenAI 兼容 chat/completions + input_audio）
 *  - TTS：edge-tts（Node 版 msedge-tts，无需密钥）
 * 密钥只从服务端环境变量读，绝不进入客户端产物。
 */
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

const BASE = (process.env.YADEA_API_BASE || 'https://token.yadea.com.cn/v1').replace(/\/+$/, '');
const KEY = process.env.YADEA_API_KEY || '';
export const ASR_MODEL = process.env.YADEA_ASR_MODEL || 'qwen3-asr-flash';
export const CHAT_MODEL = process.env.YADEA_CHAT_MODEL || 'deepseek-v4-flash';
export const DEFAULT_VOICE = process.env.TTS_DEFAULT_VOICE || 'zh-CN-XiaoxiaoNeural';

export function voiceConfigured() { return !!KEY; }

/* ------------------------------ ASR ------------------------------ */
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

/* ------------------------------ TTS ------------------------------ */
const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// 同一句台词重复合成很常见（开场白、追问），内存缓存避免重复建连
const ttsCache = new Map<string, Buffer>();
const TTS_CACHE_MAX = 60;

export async function tts(text: string, opts: { voice?: string; rate?: string } = {}): Promise<Buffer> {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('缺少要合成的文本');
  if (clean.length > 400) throw new Error('单次合成文本过长（上限 400 字）');
  const voice = opts.voice || DEFAULT_VOICE;
  const rate = opts.rate || '+0%';
  const cacheKey = `${voice}|${rate}|${clean}`;
  const hit = ttsCache.get(cacheKey);
  if (hit) return hit;

  const client = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 20000 });
  try {
    await client.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = client.toStream(escapeXml(clean), { rate });
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
      audioStream.on('close', () => resolve());
      audioStream.on('end', () => resolve());
      audioStream.on('error', (e: Error) => reject(e));
    });
    const buf = Buffer.concat(chunks);
    if (!buf.length) throw new Error('语音合成返回空音频');
    if (ttsCache.size >= TTS_CACHE_MAX) {
      const first = ttsCache.keys().next().value;
      if (first) ttsCache.delete(first);
    }
    ttsCache.set(cacheKey, buf);
    return buf;
  } finally {
    try { client.close(); } catch { /* ignore */ }
  }
}

/** 可选中文音色（供前端选择） */
export const ZH_VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓（女）' },
  { id: 'zh-CN-XiaoyiNeural', label: '晓伊（女）' },
  { id: 'zh-CN-YunxiNeural', label: '云希（男）' },
  { id: 'zh-CN-YunjianNeural', label: '云健（男）' },
  { id: 'zh-CN-YunyangNeural', label: '云扬（男·播音）' },
  { id: 'zh-CN-liaoning-XiaobeiNeural', label: '小北（东北话）' },
  { id: 'zh-CN-shaanxi-XiaoniNeural', label: '小妮（陕西话）' },
];
