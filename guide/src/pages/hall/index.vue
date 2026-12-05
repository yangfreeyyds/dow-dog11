<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view class="notice">
          原型，非雅迪官方系统。车型、价格、续航、质保、上牌等资料均为「待补充（以官方/门店为准）」——不编数字、不打包票。
        </view>
        <view class="sub" style="margin: -8rpx 0 8rpx">{{ state.knowledgeText }}</view>
        <view class="sub" style="margin: 0 0 24rpx">{{ state.scenesText }}</view>

        <view class="card learn-card" @click="goLearn">
          <view class="row">
            <text class="title">学习中心</text>
            <text class="tag-gray">学 → 考 → 练</text>
          </view>
          <view class="sub">
            {{ learnSummary }}
          </view>
        </view>

        <view class="card">
          <view class="title">① 选顾客人设</view>
          <view class="sub">终版 7 个人设 P01–P07（难度自动带入）</view>
          <view class="pgrid">
            <view
              v-for="p in personas"
              :key="p.id"
              class="pcard"
              :class="{ on: p.id === personaId }"
              @click="pickPersona(p.id)"
            >
              <text class="pname">{{ p.name }}</text>
              <text class="pid">{{ p.id }} · 难度{{ p.difficulty }}</text>
              <text class="pdesc">{{ short(p.identity) }}</text>
            </view>
          </view>
          <view v-if="personas.length === 0" class="sub">该场景没有适用人设，请先选场景。</view>
        </view>

        <view class="card">
          <view class="title">② 选场景</view>
          <view class="sub">场景与配置由电脑管理后台下发（{{ scenes.length }} 个已启用）</view>
          <view class="sgrid">
            <view
              v-for="s in scenes"
              :key="s.id"
              class="scard"
              :class="{ on: s.id === sceneId }"
              @click="pickScene(s.id)"
            >
              <text class="sname">{{ s.id }} {{ s.name }}</text>
              <text class="smeta">环节 {{ s.steps.length }} · {{ s.difficultyMin }}-{{ s.difficultyMax }} 星{{ s.requireHandoff ? ' · 须转人工' : '' }}</text>
            </view>
          </view>
          <view v-if="scene" class="sub" style="margin-top: 20rpx">场景目标：{{ scene.goal || '—' }}</view>
          <view v-if="scene" class="sub" style="margin-top: 8rpx">顾客第一句话：{{ opening }}</view>
        </view>

        <view class="card">
          <view class="row">
            <text class="title">③ 难度</text>
            <text class="red" style="font-weight: 700">{{ difficulty }} / 5</text>
          </view>
          <view class="btn-row" style="margin-top: 24rpx">
            <view class="btn-ghost" @click="stepDifficulty(-1)">难度 −</view>
            <view class="btn-ghost" @click="stepDifficulty(1)">难度 +</view>
          </view>
          <view class="sub" style="margin-top: 20rpx">
            本场景难度范围 {{ scene?.difficultyMin ?? 1 }}-{{ scene?.difficultyMax ?? 5 }}。难度 4/5 加入「要走 / 发火 / 质疑」；连续两轮敷衍会升情绪档。
          </view>
        </view>

        <view v-if="!profileReady" class="notice">
          未填学员 / 门店，成绩会记为「待补充」。可在「我的」补填。
        </view>

        <view class="card">
          <text style="font-weight: 700">本轮：{{ persona?.name }}</text>
          <text> · {{ scene?.name }} · 难度 {{ difficulty }}</text>
        </view>

        <view class="btn-red" @click="start()">开始训练</view>
        <view class="footer">雅迪导购 AI 陪练 · 导购端（uni-app，原型）</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { PERSONAS } from '../../utils/data';
import { state, openSession, profileReady, localScenes } from '../../store';
import { learnState, loadLearn } from '../../utils/learn-store';

const scenes = computed(() => (state.scenes.length ? state.scenes : localScenes()));

const personaId = ref(PERSONAS[0]?.id || 'P01');
const sceneId = ref(scenes.value[0]?.id || 'S1');
const difficulty = ref(PERSONAS[0]?.difficulty || 3);

const scene = computed(() => scenes.value.find((s) => s.id === sceneId.value) || scenes.value[0]);

/** 场景配了适用人设就只列这些人设；没配就是全部 */
const personas = computed(() => {
  const ids = scene.value?.personaIds || [];
  if (!ids.length) return PERSONAS;
  return PERSONAS.filter((p) => ids.includes(p.id));
});

const persona = computed(() => personas.value.find((p) => p.id === personaId.value) || personas.value[0]);

const opening = computed(() => {
  const s = scene.value;
  if (!s) return '';
  const d = difficulty.value;
  return d >= 5 ? s.openings.hard : d <= 2 ? s.openings.easy : s.openings.normal;
});

const short = (s: string) => (s && s.length > 18 ? `${s.slice(0, 18)}…` : s);

const clampDifficulty = (d: number) => {
  const s = scene.value;
  const lo = s?.difficultyMin ?? 1;
  const hi = s?.difficultyMax ?? 5;
  return Math.min(hi, Math.max(lo, d));
};

function pickPersona(id: string) {
  personaId.value = id;
  const p = personas.value.find((x) => x.id === id);
  if (p) difficulty.value = clampDifficulty(p.difficulty);
}

function pickScene(id: string) {
  sceneId.value = id;
}

function stepDifficulty(delta: number) {
  difficulty.value = clampDifficulty(difficulty.value + delta);
}

// 切换场景后：难度收进新场景范围，人设不在适用列表里就换成第一个
watch(scene, (s) => {
  if (!s) return;
  difficulty.value = clampDifficulty(difficulty.value);
  if (!personas.value.some((p) => p.id === personaId.value)) {
    const first = personas.value[0];
    if (first) personaId.value = first.id;
  }
});

// 配置同步完成后，如果当前选中的场景被停用或删掉了，切到第一个可用场景
watch(scenes, (list) => {
  if (!list.length) return;
  if (!list.some((s) => s.id === sceneId.value)) sceneId.value = list[0].id;
});

function start(voice = false) {
  if (!scene.value) return;
  if (voice) learnState.presetVoice = true;
  void openSession({ personaId: personaId.value, sceneId: sceneId.value, difficulty: difficulty.value });
  uni.switchTab({ url: '/pages/train/index' });
}

/* ---------------- 学习中心入口与场景预选 ---------------- */

onShow(() => {
  void loadLearn();
  // 从课程或考试成绩页跳回来时，自动选中被推荐的场景
  const preset = learnState.presetSceneId;
  if (preset && scenes.value.some((s) => s.id === preset)) {
    sceneId.value = preset;
    learnState.presetSceneId = '';
    // 成绩页点「用语音练」时，直接开训并跳到训练页，由训练页自动接通语音
    if (learnState.presetVoice) start(true);
  }
});

const learnSummary = computed(() => {
  const list = learnState.courses;
  if (!list.length) return '还没有课程，去学习中心看看';
  const done = list.reduce((a, c) => a + c.progress.done, 0);
  const total = list.reduce((a, c) => a + c.progress.total, 0);
  const passed = list.filter((c) => c.passed).length;
  return `课程 ${list.length} 门 · 已学 ${done}/${total} 章 · 通关 ${passed} 门`;
});

function goLearn() {
  uni.switchTab({ url: '/pages/learn/index' });
}
</script>

<style scoped>
.learn-card {
  border-left: 8rpx solid #e60012;
}

.pgrid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 20rpx;
}

.pcard {
  width: calc(50% - 8rpx);
  box-sizing: border-box;
  border: 2rpx solid #e6e6e6;
  border-radius: 16rpx;
  padding: 20rpx;
  display: flex;
  flex-direction: column;
  background: #fff;
}

.pcard.on {
  border-color: #e60012;
  background: #fff5f5;
}

.pname {
  font-size: 30rpx;
  font-weight: 700;
  color: #111;
}

.pid {
  font-size: 22rpx;
  color: #e60012;
  margin-top: 4rpx;
}

.pdesc {
  font-size: 22rpx;
  color: #888;
  margin-top: 8rpx;
}

.sgrid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 20rpx;
}

.scard {
  width: calc(50% - 8rpx);
  box-sizing: border-box;
  border: 2rpx solid #e6e6e6;
  border-radius: 16rpx;
  padding: 18rpx 20rpx;
  background: #fff;
  display: flex;
  flex-direction: column;
}

.sname {
  font-size: 26rpx;
  color: #111;
}

.smeta {
  font-size: 20rpx;
  color: #999;
  margin-top: 6rpx;
}

.scard.on {
  border-color: #e60012;
  background: #fff5f5;
}

.scard.on .sname {
  color: #e60012;
  font-weight: 700;
}
</style>
