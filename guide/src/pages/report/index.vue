<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view v-if="!state.report" class="card">
          <view class="empty">还没有报告，先去练一轮</view>
          <view class="btn-red" @click="goHall">去陪练大厅</view>
        </view>

        <template v-else>
          <view class="card">
            <view class="row">
              <text class="title">本轮总分</text>
              <text class="tag-gray">
                {{ state.report.meta.personaName }} · {{ state.report.meta.sceneName }} · 难度{{ state.report.meta.difficulty }} · {{ state.report.meta.turns }}轮
              </text>
            </view>
            <view class="big" :class="state.report.passed ? 'green' : 'red'">
              {{ state.report.totalScore }}<text class="unit"> / 100</text>
            </view>
            <view :class="state.report.passed ? 'green' : 'red'">
              {{ state.report.passed ? '通关 ✓（总分≥80 且无红线）' : '未通关（需专项重练）' }}
            </view>
            <view v-if="state.report.redLines.length" class="sub" style="margin-top: 16rpx">
              红线一票否决：总分封顶 60，合规表达记 0–5 分。
            </view>
          </view>

          <view class="card">
            <view class="title">五维得分（各 20 分）</view>
            <view v-for="d in dimList" :key="d.name" class="dimrow">
              <text class="dimname">{{ d.name }}</text>
              <view class="bar"><view class="fill" :style="{ width: d.pct + '%' }" /></view>
              <text class="dimval" :class="{ red: d.low }">{{ d.score }}</text>
            </view>
          </view>

          <view v-if="state.report.redLines.length" class="card">
            <view class="title red">⚠ 红线（千万别再说）</view>
            <view v-for="r in state.report.redLines" :key="r" class="li">· {{ r }}</view>
          </view>

          <view class="card">
            <view class="title">做得好的 2 点</view>
            <view v-for="s in state.report.strengths" :key="s" class="li">· {{ s }}</view>
          </view>

          <view class="card">
            <view class="title">问题清单（维度 / 原话 / 问题 / 改法）</view>
            <view v-for="p in state.report.problems" :key="p.dim + p.issue" class="prob">
              <text style="font-weight: 700">{{ p.dim }}</text>
              <text class="sub">原话：{{ p.quote }}</text>
              <text class="sub">问题：{{ p.issue }}</text>
              <text class="sub">改法：{{ p.fix }}</text>
            </view>
          </view>

          <view class="card">
            <view class="title">三句能直接照着说的话</view>
            <view v-for="(s, i) in state.report.improvedScripts" :key="i" class="script">{{ i + 1 }}. {{ s }}</view>
          </view>

          <view class="card">
            <view class="title">弱项专项：{{ state.report.weaknessFocus.dimension }}</view>
            <view v-for="p in state.report.weaknessFocus.points" :key="p" class="li">· {{ p }}</view>
          </view>

          <view class="card">
            <view class="title">推荐重练 / 下一步</view>
            <view v-for="s in state.report.recommendTraining" :key="s" class="li">· {{ s }}</view>
            <view class="divider" />
            <view v-for="s in state.report.nextSteps" :key="s" class="li">→ {{ s }}</view>
          </view>

          <view class="card"><text class="sub">{{ state.syncText }}</text></view>

          <view class="btn-row">
            <view class="btn-ghost" @click="goHall">回大厅</view>
            <view class="btn-red" @click="again">再练一次</view>
          </view>
        </template>

        <view class="footer">原型，非雅迪官方系统 · 评分由本地确定性规则生成</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { DIMENSIONS } from '../../utils/engine';
import { state, restart } from '../../store';

const dimList = computed(() => {
  const r = state.report;
  if (!r) return [];
  return DIMENSIONS.map((name) => {
    const score = r.dimensions[name] || 0;
    return { name, score, pct: score * 5, low: score < 13 };
  });
});

function goHall() {
  uni.switchTab({ url: '/pages/hall/index' });
}

function again() {
  restart();
  uni.switchTab({ url: '/pages/train/index' });
}
</script>

<style scoped>
.big {
  font-size: 88rpx;
  font-weight: 800;
  line-height: 1.2;
  margin: 12rpx 0 6rpx;
}

.unit {
  font-size: 28rpx;
  font-weight: 400;
  color: #999;
}

.dimrow {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 20rpx;
}

.dimname {
  width: 140rpx;
  font-size: 26rpx;
  color: #333;
}

.bar {
  flex: 1;
  height: 16rpx;
  background: #f0f0f0;
  border-radius: 999rpx;
  overflow: hidden;
}

.fill {
  height: 100%;
  background: #e60012;
  border-radius: 999rpx;
}

.dimval {
  width: 60rpx;
  text-align: right;
  font-weight: 700;
}

.li {
  font-size: 26rpx;
  color: #333;
  margin-top: 14rpx;
}

.prob {
  display: flex;
  flex-direction: column;
  margin-top: 20rpx;
  padding-top: 16rpx;
  border-top: 2rpx solid #f2f2f2;
}

.script {
  font-size: 26rpx;
  background: #fff7f7;
  border-left: 6rpx solid #e60012;
  padding: 16rpx 20rpx;
  border-radius: 8rpx;
  margin-top: 16rpx;
}

.divider {
  height: 2rpx;
  background: #f2f2f2;
  margin: 20rpx 0;
}
</style>
