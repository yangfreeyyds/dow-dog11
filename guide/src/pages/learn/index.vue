<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view class="notice">
          学 → 考 → 练：学完章节参加考试，考试暴露的薄弱项会自动推荐陪练场景。车型、价格、续航等未确认内容会标「待补充」。
        </view>

        <view v-if="state.error" class="notice">加载失败：{{ state.error }}</view>
        <view v-if="state.loading && !state.courses.length" class="empty">正在加载课程…</view>
        <view v-if="!state.loading && !state.courses.length && !state.error" class="empty">
          还没有课程。请在电脑管理后台「课程与章节」里配置并启用。
        </view>

        <view v-for="c in state.courses" :key="c.id" class="card">
          <view class="row">
            <text class="title">{{ c.name }}</text>
            <text v-if="c.passed" class="tag">已通关</text>
            <text v-else-if="c.bestScore !== null" class="tag-gray">最高 {{ c.bestScore }} 分</text>
          </view>
          <view class="sub">{{ c.goal }}</view>

          <view class="bar">
            <view class="bar-fill" :style="{ width: pct(c) + '%' }" />
          </view>
          <view class="sub">
            已学 {{ c.progress.done }} / {{ c.progress.total }} 章
            <text v-if="c.paper"> · {{ c.paper.name }}（及格 {{ c.paper.passScore }}）</text>
          </view>

          <view class="btn-row" style="margin-top: 24rpx">
            <view class="btn-ghost" @click="openCourse(c.id)">去学习</view>
            <view
              class="btn-red"
              :class="{ off: !canExam(c) }"
              @click="startExam(c)"
            >{{ examLabel(c) }}</view>
          </view>
        </view>

        <view v-if="state.attempts.length" class="card">
          <view class="title">最近考试</view>
          <view v-for="a in state.attempts.slice(0, 5)" :key="a.id" class="attempt">
            <view class="row">
              <text>{{ a.paperName }}</text>
              <text :class="a.passed ? 'green' : 'red'" style="font-weight: 700">{{ a.score }} 分</text>
            </view>
            <view class="sub">
              {{ a.passed ? '通过' : '未通过' }}
              <text v-if="a.weakDims.length"> · 薄弱：{{ a.weakDims.join('、') }}</text>
            </view>
          </view>
        </view>

        <view v-if="state.practice.length" class="card">
          <view class="title">陪练记录</view>
          <view class="sub">考试推荐的场景练得怎么样</view>
          <view v-for="p in state.practice" :key="p.sceneId" class="attempt">
            <view class="row">
              <text>{{ p.sceneId }}</text>
              <text :class="p.passed ? 'green' : 'red'" style="font-weight: 700">{{ p.lastScore }} 分</text>
            </view>
            <view class="sub">
              已练 {{ p.count }} 次 · 最高 {{ p.bestScore }} 分
              <text v-if="p.passed"> · 已通关</text>
            </view>
          </view>
        </view>

        <view class="footer">雅迪导购 AI 陪练 · 学习中心（原型，非雅迪官方系统）</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app';
import { learnState as state, loadLearn } from '../../utils/learn-store';
import type { CourseLite } from '../../utils/learn-types';

onShow(() => {
  void loadLearn(true);
});

const pct = (c: CourseLite) => (c.progress.total ? Math.round((c.progress.done / c.progress.total) * 100) : 0);

function canExam(c: CourseLite): boolean {
  if (!c.paper) return false;
  if (c.requireStudyBeforeExam && c.progress.done < c.progress.total) return false;
  if (c.paper.maxAttempts > 0 && c.paper.usedAttempts >= c.paper.maxAttempts) return false;
  return true;
}

function examLabel(c: CourseLite): string {
  if (!c.paper) return '暂无考试';
  if (c.requireStudyBeforeExam && c.progress.done < c.progress.total) return '学完可考';
  if (c.paper.maxAttempts > 0 && c.paper.usedAttempts >= c.paper.maxAttempts) return '次数用完';
  return c.bestScore === null ? '开始考试' : '再考一次';
}

function openCourse(id: string) {
  uni.navigateTo({ url: `/pages/learn/course?id=${encodeURIComponent(id)}` });
}

function startExam(c: CourseLite) {
  if (!c.paper) {
    uni.showToast({ title: '该课程未绑定试卷', icon: 'none' });
    return;
  }
  if (!canExam(c)) {
    uni.showToast({
      title: c.requireStudyBeforeExam && c.progress.done < c.progress.total
        ? '请先学完全部章节'
        : '已达参考次数上限',
      icon: 'none',
    });
    return;
  }
  uni.navigateTo({ url: `/pages/exam/index?paperId=${encodeURIComponent(c.paper.id)}&courseId=${encodeURIComponent(c.id)}` });
}
</script>

<style scoped>
.bar {
  height: 12rpx;
  background: #f0f0f0;
  border-radius: 999rpx;
  margin-top: 20rpx;
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  background: #e60012;
  border-radius: 999rpx;
  transition: width 0.3s;
}

.btn-red.off {
  background: #d9d9d9;
}

.attempt {
  border-top: 2rpx solid #f2f2f2;
  padding-top: 16rpx;
  margin-top: 16rpx;
  font-size: 26rpx;
}
</style>
