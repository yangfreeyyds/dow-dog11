/**
 * 实时语音对话（LiveKit WebRTC）
 *
 * 导购说话 → WebRTC 上行到 LiveKit → agent 侧 VAD 断句 + 雅迪网关 ASR
 * → 后端规则引擎出顾客台词 → 本地 TTS → WebRTC 下行播放；支持随时插话打断。
 */
import {
  Room,
  RoomEvent,
  Track,
  type RemoteAudioTrack,
  type RemoteTrackPublication,
  type RemoteParticipant,
} from 'livekit-client';
import { api } from './api';

export interface VoiceJoinOptions {
  personaId: string;
  sceneId: string;
  difficulty: number;
  guideName?: string;
  storeName?: string;
  guideId?: string;
  storeId?: string;
}

export interface VoiceJoinResult {
  sessionId: string;
  room: string;
  firstLine: string;
  persona: { id: string; name: string };
  scene: { id: string; name: string };
}

type StateListener = (s: 'idle' | 'connecting' | 'listening' | 'speaking' | 'error', msg?: string) => void;
export interface ChatPayload { type: 'guide' | 'customer'; text: string }
type ChatListener = (m: ChatPayload) => void;

let room: Room | null = null;
let sessionId = '';
let audioEl: HTMLAudioElement | null = null;
let onState: StateListener | null = null;
let onChat: ChatListener | null = null;

const emit = (s: Parameters<StateListener>[0], msg?: string) => { if (onState) onState(s, msg); };

export function onVoiceChat(fn: ChatListener) { onChat = fn; }

function playRemote(track: RemoteAudioTrack) {
  if (typeof document === 'undefined') return;
  if (!audioEl) {
    audioEl = document.createElement('audio');
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.style.display = 'none';
    document.body.appendChild(audioEl);
  }
  track.attach(audioEl);
  audioEl.play().catch(() => { /* 浏览器自动播放策略：用户已点击开始，通常不会拦 */ });
}

export function onVoiceState(fn: StateListener) { onState = fn; }

export async function joinVoice(opts: VoiceJoinOptions): Promise<VoiceJoinResult> {
  if (room) await leaveVoice();
  emit('connecting');

  // 先确认浏览器具备采集能力，避免抛出英文底层错误
  const md = (navigator as Navigator & { mediaDevices?: MediaDevices }).mediaDevices;
  if (!md || typeof md.getUserMedia !== 'function') {
    emit('error', '当前浏览器不支持麦克风采集');
    throw new Error('当前浏览器不支持麦克风采集，请换用新版 Chrome / Edge / Safari');
  }

  const r = await api.voiceToken(opts);
  const rtc = new Room({
    adaptiveStream: true,
    dynacast: true,
    audioCaptureDefaults: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  room = rtc;
  sessionId = r.sessionId;

  rtc.on(RoomEvent.TrackSubscribed, (track: Track, _pub: RemoteTrackPublication, _p: RemoteParticipant) => {
    if (track.kind === Track.Kind.Audio) {
      playRemote(track as RemoteAudioTrack);
      emit('speaking');
    }
  });
  rtc.on(RoomEvent.TrackUnsubscribed, (track: Track) => {
    if (track.kind === Track.Kind.Audio) {
      track.detach();
      emit('listening');
    }
  });
  rtc.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
    const agentSpeaking = speakers.some((s) => s.identity !== rtc.localParticipant.identity);
    emit(agentSpeaking ? 'speaking' : 'listening');
  });
  rtc.on(RoomEvent.Disconnected, () => emit('idle'));
  rtc.on(RoomEvent.MediaDevicesError, (e: Error) => emit('error', `麦克风不可用：${e.message}`));
  rtc.on(RoomEvent.DataReceived, (payload: Uint8Array, _p, _k, topic?: string) => {
    if (topic !== 'chat' || !onChat) return;
    try {
      const data = JSON.parse(new TextDecoder().decode(payload)) as ChatPayload;
      if (data && data.text) onChat(data);
    } catch { /* 忽略非 JSON 数据 */ }
  });

  await rtc.connect(r.url, r.token);
  try {
    await rtc.localParticipant.setMicrophoneEnabled(true);
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const denied = /denied|permission|notallowed/i.test(raw);
    const noDevice = /not supported|notfound|device/i.test(raw);
    const tip = denied
      ? '麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试'
      : noDevice
        ? '没有检测到可用麦克风，请检查设备或改用文本模式'
        : `麦克风启动失败：${raw}`;
    emit('error', tip);
    try { await rtc.disconnect(); } catch { /* ignore */ }
    room = null;
    throw new Error(tip);
  }
  emit('listening');

  return {
    sessionId: r.sessionId,
    room: r.room,
    firstLine: r.firstLine,
    persona: r.persona,
    scene: r.scene,
  };
}

export function currentSessionId(): string { return sessionId; }

export async function leaveVoice(): Promise<void> {
  if (room) {
    try { await room.disconnect(); } catch { /* ignore */ }
    room = null;
  }
  if (audioEl) {
    audioEl.srcObject = null;
    audioEl.remove();
    audioEl = null;
  }
  sessionId = '';
  emit('idle');
}

export function isVoiceActive(): boolean { return !!room; }
