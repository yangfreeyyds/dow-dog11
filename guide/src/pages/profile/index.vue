<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view class="card">
          <view class="title">学员 / 门店（填一次，自动带入每条成绩）</view>
          <view v-for="f in fields" :key="f.key" class="formrow">
            <text class="label">{{ f.label }}</text>
            <input
              class="finput"
              :value="form[f.key]"
              :placeholder="f.ph"
              @input="setField(f.key, $event)"
            />
          </view>
          <view class="btn-red" style="margin-top: 28rpx" @click="save">保存</view>
          <view class="sub" style="margin-top: 16rpx">不编造门店名；留空则成绩记为「待补充」。</view>
          <view v-if="tip" class="sub green">{{ tip }}</view>
        </view>

        <view class="card">
          <view class="title">语音设置</view>
          <view class="row" style="margin-top: 20rpx">
            <text class="label">自动播报顾客语音</text>
            <switch :checked="voice.autoSpeak" color="#E60012" @change="onAutoSpeak" />
          </view>
          <view class="row" style="margin-top: 20rpx">
            <text class="label">顾客音色</text>
            <picker
              mode="selector"
              :range="voiceLabels"
              :value="voiceIndex"
              @change="onVoicePick"
            >
              <text class="pick">{{ voiceLabels[voiceIndex] }} ▾</text>
            </picker>
          </view>
          <view class="sub">识别用服务端 ASR，播报用 edge-tts；播报失败会回退手机浏览器自带朗读。</view>
        </view>

        <view class="card">
          <view class="row">
            <text class="title">成绩记录</text>
            <text class="tag-gray">{{ state.recordsSource }}</text>
          </view>
          <view v-if="state.pendingCount > 0" class="notice" style="margin-top: 20rpx">
            有 {{ state.pendingCount }} 条未同步到共享数据层，点下方「重试同步」。
          </view>
          <view v-if="!state.records.length" class="empty">暂无成绩，去练一轮吧</view>
          <view v-for="r in state.records.slice(0, 50)" :key="r.record_id" class="rec">
            <view class="row">
              <text style="font-weight: 700">{{ r.persona_id }} · {{ r.scene_id }}</text>
              <text :class="r.passed ? 'green' : 'red'">{{ r.total_score }}分</text>
            </view>
            <text class="sub">
              {{ String(r.created_at || '').slice(0, 19).replace('T', ' ') }} · {{ r.guide_name || '待补充' }} · {{ r.store_name || '待补充' }}
            </text>
          </view>
        </view>

        <view class="btn-row">
          <view class="btn-ghost" @click="refresh">刷新</view>
          <view class="btn-ghost" @click="retry">重试同步</view>
        </view>

        <view class="card" style="margin-top: 24rpx">
          <view class="sub">{{ state.syncMsg }}</view>
          <view class="sub">
            接口：{{ state.health ? (state.health.source === 'cloud' ? '共享云数据库已连通' : '本地持久层（云端恢复后自动回补）') : '正在检测…' }}
          </view>
          <view v-if="state.health?.voice" class="sub">
            语音识别：{{ state.health.voice.asr.configured ? state.health.voice.asr.model : '未配置' }} · 播报：{{ state.health.voice.tts.engine }}
          </view>
        </view>

        <view class="footer">原型，非雅迪官方系统 · 导购端与电脑后台共用同一套接口与数据</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { state, loadRecords, retrySync, saveProfile, saveVoice } from '../../store';
import type { Profile } from '../../utils/storage';

const VOICES = [
  { id: 'zh-CN-XiaoxiaoNeural', label: '晓晓（女）' },
  { id: 'zh-CN-XiaoyiNeural', label: '晓伊（女）' },
  { id: 'zh-CN-YunxiNeural', label: '云希（男）' },
  { id: 'zh-CN-YunjianNeural', label: '云健（男）' },
  { id: 'zh-CN-YunyangNeural', label: '云扬（男·播音）' },
];

const fields: { key: keyof Profile; label: string; ph: string }[] = [
  { key: 'storeId', label: '门店编号', ph: '如 YD01' },
  { key: 'storeName', label: '门店名称', ph: '以门店实际名称为准' },
  { key: 'guideId', label: '学员编号', ph: '如 G003' },
  { key: 'guideName', label: '学员姓名', ph: '导购本人姓名' },
];

const form = reactive<Profile>({ ...state.profile });
const tip = ref('');
const voice = reactive({ ...state.voice });

watch(() => state.profile, (p) => { Object.assign(form, p); }, { deep: true });

const voiceLabels = VOICES.map((v) => v.label);
const voiceIndex = computed(() => {
  const i = VOICES.findIndex((v) => v.id === voice.voice);
  return i < 0 ? 0 : i;
});

function setField(key: keyof Profile, e: unknown) {
  const val = (e as { detail?: { value?: string } })?.detail?.value ?? '';
  form[key] = val;
  tip.value = '';
}

function save() {
  saveProfile({ ...form });
  tip.value = '已保存到本机';
}

function onAutoSpeak(e: unknown) {
  const checked = !!(e as { detail?: { value?: boolean } })?.detail?.value;
  voice.autoSpeak = checked;
  saveVoice({ ...voice });
}

function onVoicePick(e: unknown) {
  const idx = Number((e as { detail?: { value?: number } })?.detail?.value ?? 0);
  voice.voice = VOICES[idx]?.id || VOICES[0].id;
  saveVoice({ ...voice });
}

function refresh() { loadRecords(); }
function retry() { retrySync(); }
</script>

<style scoped>
.formrow {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 20rpx;
}

.label {
  width: 150rpx;
  font-size: 26rpx;
  color: #444;
}

.finput {
  flex: 1;
  height: 76rpx;
  background: #f7f7f7;
  border-radius: 12rpx;
  padding: 0 20rpx;
  font-size: 26rpx;
}

.pick {
  font-size: 26rpx;
  color: #e60012;
}

.rec {
  padding: 18rpx 0;
  border-top: 2rpx solid #f2f2f2;
  display: flex;
  flex-direction: column;
}
</style>
