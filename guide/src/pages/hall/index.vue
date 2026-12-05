<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view class="notice">
          原型，非雅迪官方系统。车型、价格、续航、质保、上牌等资料均为「待补充（以官方/门店为准）」——不编数字、不打包票。
        </view>
        <view class="sub" style="margin: -8rpx 0 24rpx">{{ state.knowledgeText }}</view>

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
        </view>

        <view class="card">
          <view class="title">② 选场景</view>
          <view class="sub">终版 8 个剧本 S1–S8</view>
          <view class="sgrid">
            <view
              v-for="s in scenes"
              :key="s.id"
              class="scard"
              :class="{ on: s.id === sceneId }"
              @click="sceneId = s.id"
            >
              {{ s.id }} {{ s.name }}
            </view>
          </view>
          <view v-if="scene" class="sub" style="margin-top: 20rpx">顾客第一句话：{{ scene.firstLine }}</view>
        </view>

        <view class="card">
          <view class="row">
            <text class="title">③ 难度</text>
            <text class="red" style="font-weight: 700">{{ difficulty }} / 5</text>
          </view>
          <view class="btn-row" style="margin-top: 24rpx">
            <view class="btn-ghost" @click="difficulty = Math.max(1, difficulty - 1)">难度 −</view>
            <view class="btn-ghost" @click="difficulty = Math.min(5, difficulty + 1)">难度 +</view>
          </view>
          <view class="sub" style="margin-top: 20rpx">
            难度 4/5 加入「要走 / 发火 / 质疑」；连续两轮敷衍会升情绪档。
          </view>
        </view>

        <view v-if="!profileReady" class="notice">
          未填学员 / 门店，成绩会记为「待补充」。可在「我的」补填。
        </view>

        <view class="card">
          <text style="font-weight: 700">本轮：{{ persona?.name }}</text>
          <text> · {{ scene?.name }} · 难度 {{ difficulty }}</text>
        </view>

        <view class="btn-red" @click="start">开始训练</view>
        <view class="footer">雅迪导购 AI 陪练 · 导购端（uni-app，原型）</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { PERSONAS, SCENES } from '../../utils/data';
import { state, openSession, profileReady } from '../../store';

const personas = PERSONAS;
const scenes = SCENES;

const personaId = ref(PERSONAS[0]?.id || 'P01');
const sceneId = ref(SCENES[0]?.id || 'S1');
const difficulty = ref(PERSONAS[0]?.difficulty || 3);

const persona = computed(() => personas.find((p) => p.id === personaId.value) || personas[0]);
const scene = computed(() => scenes.find((s) => s.id === sceneId.value) || scenes[0]);

const short = (s: string) => (s && s.length > 18 ? `${s.slice(0, 18)}…` : s);

function pickPersona(id: string) {
  personaId.value = id;
  const p = personas.find((x) => x.id === id);
  if (p) difficulty.value = p.difficulty;
}

function start() {
  openSession({ personaId: personaId.value, sceneId: sceneId.value, difficulty: difficulty.value });
  uni.switchTab({ url: '/pages/train/index' });
}
</script>

<style scoped>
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
  font-size: 26rpx;
  background: #fff;
}

.scard.on {
  border-color: #e60012;
  color: #e60012;
  background: #fff5f5;
  font-weight: 700;
}
</style>
