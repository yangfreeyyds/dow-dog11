<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view v-if="!result" class="empty">没有可显示的考试成绩。</view>

        <template v-else>
          <view class="card score-card">
            <view class="score" :class="result.passed ? 'green' : 'red'">{{ result.score }}</view>
            <view class="score-label">
              {{ result.passed ? '通过' : '未通过' }} · {{ result.paperName }}
            </view>
            <view class="sub">
              用时 {{ minutes }} 分钟
              <text v-if="result.wrongIds.length"> · 错题 {{ result.wrongIds.length }} 道</text>
            </view>
          </view>

          <view v-if="result.weakDims.length" class="notice">
            薄弱项：{{ result.weakDims.join('、') }}。建议先去练下面推荐的场景，再回来重考。
          </view>

          <view v-if="result.recommendedScenes.length" class="card">
            <view class="title">考后去练</view>
            <view class="sub">按你的薄弱维度自动推荐，练完再考一次</view>
            <view class="scene-row">
              <view
                v-for="sid in result.recommendedScenes"
                :key="sid"
                class="scene-chip"
                @click="goPractice(sid)"
              >{{ sid }} 去陪练 →</view>
            </view>
            <view v-for="sid in result.recommendedScenes" :key="sid + '-stat'" class="practice-line">
              <text v-if="practiceOf(sid)">
                {{ sid }} 已练 {{ practiceOf(sid)!.count }} 次 · 最高 {{ practiceOf(sid)!.bestScore }} 分
                · 最近 {{ practiceOf(sid)!.lastScore }} 分{{ practiceOf(sid)!.passed ? '（已通关）' : '' }}
              </text>
              <text v-else>{{ sid }} 还没练过</text>
            </view>
            <view
              class="btn-red voice-btn"
              @click="goPractice(result.recommendedScenes[0], true)"
            >🎧 用语音练 {{ result.recommendedScenes[0] }}（可插话）</view>
            <view class="sub voice-tip">语音模式由顾客实时发声，可随时打断；文本模式适合安静环境。</view>
          </view>

          <view class="card">
            <view class="title">各维度得分</view>
            <view v-for="d in dims" :key="d.name" class="dim">
              <view class="row">
                <text>{{ d.name }}</text>
                <text :class="d.rate < 0.6 ? 'red' : 'green'">{{ Math.round(d.rate * 100) }}%</text>
              </view>
              <view class="bar">
                <view class="bar-fill" :class="{ weak: d.rate < 0.6 }" :style="{ width: Math.round(d.rate * 100) + '%' }" />
              </view>
            </view>
          </view>

          <view v-if="review.length" class="card">
            <view class="title">题目解析（{{ review.length }}）</view>
            <view v-for="(item, i) in review" :key="item.id" class="review">
              <view class="row">
                <text class="tag-gray">{{ i + 1 }} · {{ item.dim }}</text>
                <text :class="item.rate >= 1 ? 'green' : 'red'">
                  {{ item.rate >= 1 ? '全对' : item.rate > 0 ? '部分正确' : '错误' }}
                </text>
              </view>
              <view class="stem">{{ item.content }}</view>
              <view class="sub">你的作答：{{ myAnswer(item.id) }}</view>
              <view class="sub">参考答案：{{ rightAnswer(item) }}</view>
              <view v-if="item.solution" class="solution">解析：{{ item.solution }}</view>
            </view>
          </view>

          <view class="btn-row">
            <view class="btn-ghost" @click="backToLearn">回学习中心</view>
            <view class="btn-red" @click="retry">再考一次</view>
          </view>
          <view class="footer">成绩已同步到云端，管理后台可查</view>
        </template>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { learnState, practiceOf } from '../../utils/learn-store';
import type { ReviewItem } from '../../utils/learn-types';

const result = computed(() => learnState.lastResult);
const review = computed(() => learnState.lastReview);

const minutes = computed(() => Math.max(1, Math.round((result.value?.durationSec || 0) / 60)));

const dims = computed(() => {
  const map = result.value?.dimScores || {};
  return Object.entries(map)
    .filter(([, v]) => v.max > 0)
    .map(([name, v]) => ({ name, rate: v.rate }));
});

function myAnswer(qid: string): string {
  const a = result.value?.answers?.[qid];
  if (a === undefined || a === null || a === '') return '未作答';
  if (Array.isArray(a)) return a.join('、');
  if (typeof a === 'object') {
    return Object.values(a as Record<string, string>).filter(Boolean).join(' / ') || '未作答';
  }
  return String(a);
}

function rightAnswer(item: ReviewItem): string {
  if (item.type === 'choice' || item.type === 'judge') {
    return (item.options || []).filter((o) => o.correct).map((o) => `${o.id}. ${o.content}`).join('；');
  }
  if (item.type === 'blank') {
    return (item.blanks || []).map((b) => b.answer).join(' / ');
  }
  return item.answerText || (item.keywords || []).join('、');
}

function goPractice(sceneId: string, voice = false) {
  learnState.presetSceneId = sceneId;
  learnState.presetVoice = voice;
  uni.switchTab({ url: '/pages/hall/index' });
}

function backToLearn() {
  uni.switchTab({ url: '/pages/learn/index' });
}

function retry() {
  const r = result.value;
  if (!r) return;
  uni.redirectTo({
    url: `/pages/exam/index?paperId=${encodeURIComponent(r.paperId)}&courseId=${encodeURIComponent(r.courseId)}`,
  });
}
</script>

<style scoped>
.score-card {
  text-align: center;
}

.score {
  font-size: 96rpx;
  font-weight: 800;
  line-height: 1.1;
}

.score-label {
  font-size: 28rpx;
  color: #333;
  margin-top: 8rpx;
}

.scene-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 20rpx;
}

.scene-chip {
  background: #fff5f5;
  border: 2rpx solid #ffd6d8;
  color: #b3000d;
  border-radius: 999rpx;
  padding: 12rpx 24rpx;
  font-size: 26rpx;
}

.voice-btn {
  margin-top: 24rpx;
  text-align: center;
}

.voice-tip {
  margin-top: 12rpx;
  font-size: 24rpx;
}

.practice-line {
  margin-top: 14rpx;
  font-size: 24rpx;
  color: #666;
}

.dim {
  margin-top: 20rpx;
  font-size: 26rpx;
}

.bar {
  height: 12rpx;
  background: #f0f0f0;
  border-radius: 999rpx;
  margin-top: 8rpx;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  background: #0a8f3c;
  border-radius: 999rpx;
}

.bar-fill.weak {
  background: #e60012;
}

.review {
  border-top: 2rpx solid #f2f2f2;
  padding-top: 20rpx;
  margin-top: 20rpx;
}

.stem {
  font-size: 28rpx;
  font-weight: 600;
  color: #111;
  margin: 12rpx 0;
  line-height: 1.6;
}

.solution {
  margin-top: 12rpx;
  background: #fafbfc;
  border-left: 6rpx solid #e60012;
  border-radius: 8rpx;
  padding: 16rpx 20rpx;
  font-size: 26rpx;
  line-height: 1.7;
  color: #333;
}
</style>
