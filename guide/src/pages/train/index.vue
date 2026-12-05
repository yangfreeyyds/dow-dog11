<template>
  <view class="page">
    <view v-if="!state.session" class="pad">
      <view class="empty">请先到「陪练大厅」选人设和场景</view>
      <view class="btn-red" @click="goHall">去陪练大厅</view>
    </view>

    <template v-else>
      <view class="head">
        <view class="row">
          <view>
            <view class="title">{{ state.session.persona.name }} · {{ state.session.scene.name }}</view>
            <view class="sub">
              难度 {{ state.session.difficulty }} · 第 {{ state.session.turn }} 轮 · {{ askedCount }}/5 问已覆盖
            </view>
          </view>
          <text class="tag">训练中</text>
        </view>
      </view>

      <view v-if="!profileReady" class="notice" style="margin: 0 24rpx 16rpx">
        未填学员/门店，成绩会记为「待补充」。可在「我的」补填。
      </view>

      <scroll-view scroll-y class="scroll chat" :scroll-into-view="lastId" scroll-with-animation>
        <view
          v-for="m in state.messages"
          :id="'m' + m.idx"
          :key="m.idx"
          class="bubble"
          :class="m.role"
        >
          <text class="who">{{ m.who }}<text v-if="m.via === 'asr'" class="via"> · 语音</text></text>
          <text class="txt">{{ m.text }}</text>
        </view>
        <view v-if="state.thinking" class="bubble customer">
          <text class="who">{{ state.session.persona.name }}（顾客）</text>
          <text class="txt">正在想…</text>
        </view>
      </scroll-view>

      <view class="voicebar">
        <view
          class="mic"
          :class="{ on: recording, busy: state.thinking }"
          @click="toggleRecord"
        >
          {{ recording ? '正在录音…点击结束' : '🎤 点一下开始说话' }}
        </view>
        <view class="vopt" @click="toggleSpeak">
          {{ state.voice.autoSpeak ? '🔊 自动播报开' : '🔇 自动播报关' }}
        </view>
      </view>

      <!-- 实时语音对话（LiveKit WebRTC，可插话打断） -->
      <view class="livebar">
        <view v-if="!liveOn" class="live-btn" @click="startLive">🎧 实时语音对话（可插话）</view>
        <template v-else>
          <view class="live-status" :class="liveState">
            <text class="dot" />
            <text>{{ liveText }}</text>
          </view>
          <view class="live-end" @click="stopLive">结束并生成报告</view>
        </template>
        <view v-if="liveMsg" class="live-msg">{{ liveMsg }}</view>
      </view>

      <view class="inputbar">
        <input
          v-model="input"
          class="input"
          placeholder="用平时卖车的话回顾客…"
          confirm-type="send"
          @confirm="submit"
        />
        <view class="send" :class="{ busy: state.thinking }" @click="submit">发送</view>
      </view>

      <view class="btn-row" style="padding: 0 24rpx 24rpx">
        <view class="btn-ghost" @click="restart">重练</view>
        <view class="btn-red" @click="finish">结束训练，生成报告</view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { state, sendGuideText, finishSession, restart as restartSession, profileReady, saveVoice } from '../../store';
import { startRecording, stopRecording, cancelRecording, recognize, stopSpeak, MAX_SECONDS } from '../../utils/voice';
import { joinVoice, leaveVoice, onVoiceState, onVoiceChat, currentSessionId } from '../../utils/realtime';
import { api } from '../../utils/api';
import { toMobileReport } from '../../utils/report-map';
import { learnState } from '../../utils/learn-store';

const input = ref('');
const recording = ref(false);
let autoStop: ReturnType<typeof setTimeout> | null = null;

/* ---------------- 实时语音对话 ---------------- */
const liveOn = ref(false);
const liveState = ref<'idle' | 'connecting' | 'listening' | 'speaking' | 'error'>('idle');
const liveMsg = ref('');
const liveText = computed(() => ({
  idle: '未连接',
  connecting: '正在接通…',
  listening: '你在说 · 顾客在听',
  speaking: '顾客正在说话（可随时插话）',
  error: '连接异常',
}[liveState.value]));

onVoiceState((s, msg) => {
  liveState.value = s;
  if (msg) liveMsg.value = msg;
});

/** 实时对话的文本同步到聊天区（导购识别结果 + 顾客回复） */
onVoiceChat((m) => {
  const s = state.session;
  if (!s) return;
  // 实时会话的开场白与本地会话开场白相同，避免重复显示
  const last = state.messages[state.messages.length - 1];
  if (last && last.role === m.type && last.text === m.text) return;
  state.messages.push({
    idx: state.messages.length,
    role: m.type,
    who: m.type === 'guide' ? '我（导购）' : `${s.persona.name}（顾客）`,
    text: m.text,
    via: m.type === 'guide' ? 'asr' : undefined,
  });
});

async function startLive() {
  const s = state.session;
  if (!s || liveOn.value) return;
  liveMsg.value = '';
  stopSpeak();
  cancelRecording();
  recording.value = false;
  try {
    await joinVoice({
      personaId: s.persona.id,
      sceneId: s.scene.id,
      difficulty: s.difficulty,
      guideName: state.profile.guideName,
      storeName: state.profile.storeName,
      guideId: state.profile.guideId,
      storeId: state.profile.storeId,
    });
    liveOn.value = true;
  } catch (e) {
    liveOn.value = false;
    liveMsg.value = `无法开始实时对话：${e instanceof Error ? e.message : String(e)}`;
  }
}

/**
 * 考后补弱一键进语音：成绩页点「用语音练」→ 大厅开训 → 这里自动接通。
 * 等 messages 出来再接（flush: post），这样 startLive 里的 stopSpeak()
 * 能把本地播报的开场白停掉，避免和顾客实时语音叠在一起。
 */
watch(
  () => state.messages.length,
  (n) => {
    if (!n || !learnState.presetVoice || !state.session) return;
    learnState.presetVoice = false;
    void startLive();
  },
  { flush: 'post' },
);

async function stopLive() {
  const s = state.session;
  const sid = currentSessionId();
  await leaveVoice();
  liveOn.value = false;
  if (!s || !sid) return;
  try {
    const r = await api.voiceFinish({
      sessionId: sid,
      guideName: state.profile.guideName,
      storeName: state.profile.storeName,
      guideId: state.profile.guideId,
      storeId: state.profile.storeId,
    });
    state.report = toMobileReport(r.report, {
      personaId: s.persona.id, personaName: s.persona.name,
      sceneId: s.scene.id, sceneName: s.scene.name,
      difficulty: s.difficulty, turns: s.turn,
    });
    uni.switchTab({ url: '/pages/report/index' });
  } catch (e) {
    liveMsg.value = `生成报告失败：${e instanceof Error ? e.message : String(e)}`;
  }
}

const askedCount = computed(() => {
  const s = state.session;
  if (!s) return 0;
  return Object.keys(s.asked).filter((k) => s.asked[k]).length;
});

const lastId = computed(() => {
  const n = state.messages.length;
  return n ? `m${state.messages[n - 1].idx}` : '';
});

function goHall() {
  uni.switchTab({ url: '/pages/hall/index' });
}

async function submit() {
  const t = input.value.trim();
  if (!t || state.thinking) return;
  input.value = '';
  stopSpeak();
  await sendGuideText(t);
}

function restart() {
  stopSpeak();
  cancelRecording();
  recording.value = false;
  restartSession();
}

async function finish() {
  stopSpeak();
  await finishSession();
  uni.switchTab({ url: '/pages/report/index' });
}

function toggleSpeak() {
  const next = { ...state.voice, autoSpeak: !state.voice.autoSpeak };
  saveVoice(next);
  if (!next.autoSpeak) stopSpeak();
}

async function toggleRecord() {
  if (state.thinking) return;
  if (!recording.value) {
    try {
      stopSpeak();
      await startRecording();
      recording.value = true;
      autoStop = setTimeout(() => { void toggleRecord(); }, MAX_SECONDS * 1000);
    } catch (e) {
      recording.value = false;
      uni.showToast({
        title: `无法录音：${e instanceof Error ? e.message : String(e)}`,
        icon: 'none',
        duration: 2500,
      });
    }
    return;
  }
  recording.value = false;
  if (autoStop) { clearTimeout(autoStop); autoStop = null; }
  try {
    const rec = await stopRecording();
    uni.showLoading({ title: '识别中…', mask: true });
    let text = '';
    try { text = await recognize(rec); } finally { uni.hideLoading(); }
    if (!text) {
      uni.showToast({ title: '没听清，请再说一遍', icon: 'none' });
      return;
    }
    await sendGuideText(text, 'asr');
  } catch (e) {
    uni.showToast({
      title: `语音识别失败：${e instanceof Error ? e.message : String(e)}`,
      icon: 'none',
      duration: 2500,
    });
  }
}

onUnmounted(() => {
  if (autoStop) clearTimeout(autoStop);
  cancelRecording();
  stopSpeak();
  void leaveVoice();
});
</script>

<style scoped>
.head {
  background: #fff;
  padding: 24rpx;
  margin-bottom: 16rpx;
}

.chat {
  padding: 0 24rpx;
}

.bubble {
  max-width: 82%;
  border-radius: 20rpx;
  padding: 18rpx 22rpx;
  margin-bottom: 20rpx;
  display: flex;
  flex-direction: column;
}

.bubble.guide {
  margin-left: auto;
  background: #e60012;
  color: #fff;
}

.bubble.customer {
  margin-right: auto;
  background: #fff;
  color: #1a1a1a;
  box-shadow: 0 2rpx 10rpx rgba(0, 0, 0, 0.05);
}

.who {
  font-size: 22rpx;
  opacity: 0.75;
  margin-bottom: 6rpx;
}

.via {
  color: #ffd0d3;
}

.txt {
  font-size: 28rpx;
  line-height: 1.5;
  white-space: pre-wrap;
}

.voicebar {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 12rpx 24rpx 0;
}

.mic {
  flex: 1;
  height: 84rpx;
  line-height: 84rpx;
  text-align: center;
  border-radius: 999rpx;
  background: #fff;
  border: 2rpx solid #e60012;
  color: #e60012;
  font-size: 28rpx;
  font-weight: 700;
}

.mic.on {
  background: #e60012;
  color: #fff;
}

.mic.busy {
  opacity: 0.5;
}

.vopt {
  font-size: 24rpx;
  color: #666;
  padding: 0 12rpx;
  white-space: nowrap;
}

.inputbar {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 16rpx 24rpx;
}

.input {
  flex: 1;
  height: 80rpx;
  background: #fff;
  border-radius: 999rpx;
  padding: 0 28rpx;
  font-size: 28rpx;
  border: 2rpx solid #e6e6e6;
}

.send {
  width: 140rpx;
  height: 80rpx;
  line-height: 80rpx;
  text-align: center;
  border-radius: 999rpx;
  background: #e60012;
  color: #fff;
  font-size: 28rpx;
  font-weight: 700;
}

.send.busy {
  opacity: 0.5;
}

/* ---------------- 实时语音对话 ---------------- */
.livebar {
  padding: 0 24rpx 16rpx;
}

.live-btn {
  height: 88rpx;
  line-height: 88rpx;
  text-align: center;
  border-radius: 999rpx;
  background: #111;
  color: #fff;
  font-size: 30rpx;
  font-weight: 700;
}

.live-status {
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 88rpx;
  padding: 0 28rpx;
  border-radius: 999rpx;
  background: #f5f5f5;
  font-size: 28rpx;
  color: #333;
}

.live-status .dot {
  width: 18rpx;
  height: 18rpx;
  border-radius: 50%;
  background: #999;
}

.live-status.listening .dot {
  background: #07c160;
}

.live-status.speaking .dot {
  background: #e60012;
}

.live-status.error .dot {
  background: #ff9500;
}

.live-end {
  margin-top: 16rpx;
  height: 80rpx;
  line-height: 80rpx;
  text-align: center;
  border-radius: 999rpx;
  border: 2rpx solid #e60012;
  color: #e60012;
  font-size: 28rpx;
  font-weight: 700;
}

.live-msg {
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #ff9500;
}
</style>
