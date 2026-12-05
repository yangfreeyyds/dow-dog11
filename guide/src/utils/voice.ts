/**
 * 实时语音（导购端）
 *  - 录音：H5 用 Web Audio 采 PCM → 16kHz 单声道 16bit WAV（已实测 ASR 支持，避开 iOS 格式差异）
 *          非 H5 端用 uni.getRecorderManager()（mp3/aac）
 *  - 识别：录音 base64 → /api/asr（服务端 qwen3-asr-flash）
 *  - 播报：文字 → /api/tts（服务端 edge-tts）；失败回退浏览器自带朗读
 */
import { api } from './api';

export interface RecordResult { base64: string; mime: string; durationMs: number; seconds: number }

const TARGET_RATE = 16000;
export const MAX_SECONDS = 30;

type AudioCtor = typeof AudioContext;

const getAudioCtor = (): AudioCtor | undefined => {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext || w.webkitAudioContext;
};

interface RecState {
  stream: MediaStream;
  ctx: AudioContext;
  proc: ScriptProcessorNode;
  chunks: Float32Array[];
  startAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}
let rec: RecState | null = null;

const isH5Audio = () =>
  typeof window !== 'undefined'
  && typeof navigator !== 'undefined'
  && !!navigator.mediaDevices
  && !!getAudioCtor();

export const isRecording = () => rec !== null;
export const canRecord = () => isH5Audio() || typeof uni.getRecorderManager === 'function';

/* ------------------------------ 录音 ------------------------------ */
export async function startRecording(): Promise<void> {
  if (rec) return;
  if (!isH5Audio()) {
    // 非 H5 端（小程序 / App）：走平台录音器
    const mgr = uni.getRecorderManager();
    mgr.start({ duration: MAX_SECONDS * 1000, format: 'mp3', sampleRate: 16000, numberOfChannels: 1 });
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const AC = getAudioCtor();
  if (!AC) throw new Error('当前浏览器不支持录音');
  const ctx = new AC();
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;                       // 只采集不外放，避免啸叫
  const chunks: Float32Array[] = [];
  proc.onaudioprocess = (e: AudioProcessingEvent) => {
    chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  };
  src.connect(proc);
  proc.connect(mute);
  mute.connect(ctx.destination);
  const timer = setTimeout(() => { /* 超时由页面调用 stopRecording 收尾 */ }, MAX_SECONDS * 1000);
  rec = { stream, ctx, proc, chunks, startAt: Date.now(), timer };
}

function floatToWav16k(chunks: Float32Array[], inputRate: number): ArrayBuffer {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const merged = new Float32Array(total);
  let off = 0;
  chunks.forEach((c) => { merged.set(c, off); off += c.length; });
  const outLen = Math.max(1, Math.floor((total * TARGET_RATE) / inputRate));
  const buf = new ArrayBuffer(44 + outLen * 2);
  const dv = new DataView(buf);
  const wr = (o: number, s: string) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, 'RIFF'); dv.setUint32(4, 36 + outLen * 2, true); wr(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, TARGET_RATE, true); dv.setUint32(28, TARGET_RATE * 2, true);
  dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wr(36, 'data'); dv.setUint32(40, outLen * 2, true);
  for (let i = 0; i < outLen; i++) {
    const idx = (i * inputRate) / TARGET_RATE;
    const i0 = Math.floor(idx);
    const i1 = Math.min(i0 + 1, total - 1);
    const frac = idx - i0;
    const v = merged[i0] * (1 - frac) + (merged[i1] ?? 0) * frac;
    dv.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true);
  }
  return buf;
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)) as unknown as number[]);
  }
  return btoa(bin);
}

export async function stopRecording(): Promise<RecordResult> {
  if (!isH5Audio()) {
    // 非 H5：等待录音结束回调取文件
    return new Promise((resolve, reject) => {
      const mgr = uni.getRecorderManager();
      mgr.onStop((res: { tempFilePath: string; duration?: number }) => {
        try {
          const fs = uni.getFileSystemManager();
          const base64 = fs.readFileSync(res.tempFilePath, 'base64') as string;
          resolve({ base64, mime: 'audio/mp3', durationMs: res.duration || 0, seconds: (res.duration || 0) / 1000 });
        } catch (e) {
          reject(new Error('读取录音文件失败'));
        }
      });
      mgr.stop();
    });
  }
  if (!rec) throw new Error('当前没有在录音');
  const { stream, ctx, proc, chunks, startAt, timer } = rec;
  rec = null;
  if (timer) clearTimeout(timer);
  try { proc.disconnect(); } catch { /* ignore */ }
  stream.getTracks().forEach((t) => t.stop());
  const inputRate = ctx.sampleRate;
  try { await ctx.close(); } catch { /* ignore */ }
  if (!chunks.length) throw new Error('没有采到声音，请检查麦克风权限');
  const wav = floatToWav16k(chunks, inputRate);
  const seconds = Math.max(0.1, (wav.byteLength - 44) / 2 / TARGET_RATE);
  return { base64: toBase64(wav), mime: 'audio/wav', durationMs: Date.now() - startAt, seconds };
}

export function cancelRecording(): void {
  if (!rec) return;
  const { stream, ctx, proc, timer } = rec;
  rec = null;
  if (timer) clearTimeout(timer);
  try { proc.disconnect(); } catch { /* ignore */ }
  stream.getTracks().forEach((t) => t.stop());
  try { void ctx.close(); } catch { /* ignore */ }
}

/* ------------------------------ 识别 ------------------------------ */
export async function recognize(r: RecordResult): Promise<string> {
  const res = await api.asr(r.base64, r.mime);
  return (res.text || '').trim();
}

/* ------------------------------ 播报 ------------------------------ */
let audio: UniApp.InnerAudioContext | null = null;
let lastUrl = '';

export function stopSpeak(): void {
  if (audio) {
    try { audio.stop(); audio.destroy(); } catch { /* ignore */ }
    audio = null;
  }
  if (lastUrl) {
    try { URL.revokeObjectURL(lastUrl); } catch { /* ignore */ }
    lastUrl = '';
  }
  if (typeof speechSynthesis !== 'undefined') {
    try { speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

function playUrl(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      stopSpeak();
      if (err) reject(err); else resolve();
    };
    const a = uni.createInnerAudioContext();
    audio = a;
    a.src = url;
    a.onEnded(() => finish());
    a.onError(() => finish(new Error('音频播放失败')));
    // 浏览器自动播放策略可能让 play() 既不成功也不报错，必须有超时兜底，否则会把会话卡住
    timer = setTimeout(() => finish(new Error('音频播放超时')), 12000);
    try { a.play(); } catch { finish(new Error('无法播放音频')); }
  });
}

export type SpeakSource = 'server' | 'browser' | 'none';

/**
 * 播报一句话：优先本地 Kokoro（服务端降级 edge-tts），失败回退浏览器朗读。
 *
 * 长句走「按句流水线」：先合成第一段立刻开口，同时在后台预取后续段。
 * 本地 Kokoro 整句合成 45 字要 2.2s，但首段只要 0.7s，开口等待差别很明显。
 * 短句（≤24 字）走整句，避免切得太碎影响语调连贯。
 */
export async function speak(text: string, opts: { voice?: string; rate?: string; speed?: number } = {}): Promise<SpeakSource> {
  const clean = String(text || '').replace(/（[^）]*）/g, '').trim();
  if (!clean) return 'none';
  stopSpeak();

  if (clean.length > 24) {
    try {
      return await speakSegmented(clean, opts);
    } catch {
      /* 分段失败回退整体合成 */
    }
  }

  try {
    const { buffer, mime } = await api.tts(clean, opts);
    // 本地引擎返回 WAV，云端返回 MP3，必须按实际类型构造 Blob，否则播放器解不出来
    const blob = new Blob([buffer], { type: mime || 'audio/mpeg' });
    lastUrl = URL.createObjectURL(blob);
    await playUrl(lastUrl);
    return 'server';
  } catch {
    /* 回退浏览器朗读 */
  }
  if (typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
    try {
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'zh-CN';
      u.rate = 1.05;
      speechSynthesis.speak(u);
      return 'browser';
    } catch { /* ignore */ }
  }
  return 'none';
}

/** 按句分段播报：边播边取，首段出声最快 */
async function speakSegmented(
  text: string,
  opts: { voice?: string; rate?: string; speed?: number },
): Promise<SpeakSource> {
  const segs = splitForSpeech(text);
  if (segs.length <= 1) throw new Error('无需分段');

  // 取一段并带出它的真实 MIME（本地 WAV / 云端 MP3）
  const fetchSeg = (s: string) => api.tts(s, opts).then((r) => ({ buffer: r.buffer, mime: r.mime }));

  // 预取队列：先拿第一段，其余在当前段播放时并行取
  let next: Promise<{ buffer: ArrayBuffer; mime: string }> | null = fetchSeg(segs[0]);
  for (let i = 0; i < segs.length; i++) {
    const cur = await next!;
    // 提前发起下一段，与当前段播放并行
    next = i + 1 < segs.length ? fetchSeg(segs[i + 1]) : null;

    const blob = new Blob([cur.buffer], { type: cur.mime || 'audio/wav' });
    const url = URL.createObjectURL(blob);
    try {
      await playUrl(url);
    } finally {
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
  }
  return 'server';
}

/** 按中文标点切句，短句合并到 12 字以上，避免碎片化 */
function splitForSpeech(text: string): string[] {
  const parts = text.split(/(?<=[。！？；，、!?;,\n])/);
  const out: string[] = [];
  let buf = '';
  for (const p of parts) {
    buf += p;
    if (buf.trim().length >= 12) { out.push(buf); buf = ''; }
  }
  if (buf.trim()) out.push(buf);
  return out.filter((s) => s.trim());
}
