<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view v-if="!course" class="empty">课程不存在或已停用。</view>

        <template v-else>
          <view class="card">
            <view class="row">
              <text class="title">{{ course.name }}</text>
              <text class="tag-gray">{{ course.progress.done }}/{{ course.progress.total }} 章</text>
            </view>
            <view class="sub">{{ course.goal }}</view>
          </view>

          <view class="chips">
            <view
              v-for="(ch, i) in course.chapters"
              :key="ch.id"
              class="chip"
              :class="{ on: i === index, done: ch.done }"
              @click="index = i"
            >
              {{ i + 1 }}. {{ ch.title }}
            </view>
          </view>

          <view v-if="chapter" class="card">
            <view class="row">
              <text class="title">第 {{ index + 1 }} 章 · {{ chapter.title }}</text>
              <text v-if="chapter.done" class="tag">已学</text>
            </view>
            <view v-if="chapter.pending" class="notice" style="margin-top: 16rpx">
              本节含待门店补充的资料，请勿当作定论；遇到相关问题一律按「官方口径兜底」回答。
            </view>

            <view class="body">
              <text v-for="(line, i) in lines" :key="i" class="line">{{ line }}</text>
            </view>

            <view v-if="chapter.keyPoints.length" class="points">
              <view class="points-title">要点</view>
              <view v-for="(k, i) in chapter.keyPoints" :key="i" class="point">· {{ k }}</view>
            </view>

            <view v-if="chapter.sceneIds.length" class="scenes">
              <view class="points-title">学完去练</view>
              <view class="scene-row">
                <view
                  v-for="sid in chapter.sceneIds"
                  :key="sid"
                  class="scene-chip"
                  @click="goPractice(sid)"
                >{{ sid }} 去陪练 →</view>
              </view>
            </view>

            <view class="btn-row" style="margin-top: 28rpx">
              <view v-if="index > 0" class="btn-ghost" @click="index -= 1">上一章</view>
              <view class="btn-red" @click="markDone">
                {{ chapter.done ? (isLast ? '已学完' : '下一章') : (isLast ? '学完并完成课程' : '学完，下一章') }}
              </view>
            </view>
            <view v-if="saving" class="sub" style="text-align: center">正在保存进度…</view>
          </view>

          <view v-if="course.paper" class="card">
            <view class="row">
              <text class="title">结课考试</text>
              <text class="tag-gray">及格 {{ course.paper.passScore }} 分</text>
            </view>
            <view class="sub">{{ course.paper.name }}｜{{ course.paper.desc }}</view>
            <view class="sub">
              {{ course.paper.durationMinutes ? `限时 ${course.paper.durationMinutes} 分钟` : '不限时' }}
              <text v-if="course.bestScore !== null"> · 你的最高分 {{ course.bestScore }}</text>
            </view>
            <view class="btn-red" :class="{ off: !canExam }" style="margin-top: 24rpx" @click="startExam">
              {{ canExam ? '开始考试' : '学完全部章节后可考' }}
            </view>
          </view>
        </template>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { learnState, loadLearn, completeChapter, findCourse } from '../../utils/learn-store';

const courseId = ref('');
const index = ref(0);
const saving = ref(false);
/** 防连点：整段「标记学完 + 翻章」期间只允许执行一次 */
const busy = ref(false);

onLoad((q) => {
  courseId.value = String((q as Record<string, string>)?.id || '');
  void loadLearn();
});

const course = computed(() => findCourse(courseId.value));
const chapter = computed(() => course.value?.chapters[index.value]);
const isLast = computed(() => !!course.value && index.value >= course.value.chapters.length - 1);
const lines = computed(() => (chapter.value?.content || '').split('\n').filter((l) => l.trim()));

const canExam = computed(() => {
  const c = course.value;
  if (!c || !c.paper) return false;
  if (c.requireStudyBeforeExam && c.progress.done < c.progress.total) return false;
  if (c.paper.maxAttempts > 0 && c.paper.usedAttempts >= c.paper.maxAttempts) return false;
  return true;
});

async function markDone() {
  const c = course.value;
  const ch = chapter.value;
  if (!c || !ch) return;
  // 防连点：一次点击只推进一章，避免跳章漏学
  if (busy.value) return;
  busy.value = true;
  try {
    if (!ch.done) {
      saving.value = true;
      try {
        await completeChapter(c.id, ch.id);
      } catch (e) {
        uni.showToast({ title: e instanceof Error ? e.message : '保存失败', icon: 'none' });
        saving.value = false;
        return;
      }
      saving.value = false;
    }
    if (!isLast.value) index.value += 1;
    else uni.showToast({ title: '本课程已全部学完', icon: 'none' });
  } finally {
    busy.value = false;
  }
}

function goPractice(sceneId: string) {
  learnState.presetSceneId = sceneId;
  uni.switchTab({ url: '/pages/hall/index' });
}

function startExam() {
  const c = course.value;
  if (!c || !c.paper) return;
  if (!canExam.value) {
    uni.showToast({ title: '请先学完全部章节', icon: 'none' });
    return;
  }
  uni.navigateTo({ url: `/pages/exam/index?paperId=${encodeURIComponent(c.paper.id)}&courseId=${encodeURIComponent(c.id)}` });
}
</script>

<style scoped>
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-bottom: 24rpx;
}

.chip {
  background: #fff;
  border: 2rpx solid #e6e6e6;
  border-radius: 999rpx;
  padding: 10rpx 22rpx;
  font-size: 24rpx;
  color: #555;
}

.chip.on {
  border-color: #e60012;
  color: #e60012;
  background: #fff5f5;
  font-weight: 700;
}

.chip.done::after {
  content: ' ✓';
  color: #0a8f3c;
}

.body {
  margin-top: 20rpx;
}

.line {
  display: block;
  font-size: 28rpx;
  line-height: 1.75;
  color: #222;
  margin-bottom: 12rpx;
}

.points {
  margin-top: 24rpx;
  background: #fafbfc;
  border-left: 6rpx solid #e60012;
  border-radius: 8rpx;
  padding: 20rpx 24rpx;
}

.points-title {
  font-size: 26rpx;
  font-weight: 700;
  color: #111;
  margin-bottom: 10rpx;
}

.point {
  font-size: 26rpx;
  line-height: 1.7;
  color: #333;
}

.scenes {
  margin-top: 24rpx;
}

.scene-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.scene-chip {
  background: #fff5f5;
  border: 2rpx solid #ffd6d8;
  color: #b3000d;
  border-radius: 999rpx;
  padding: 10rpx 22rpx;
  font-size: 24rpx;
}

.btn-red.off {
  background: #d9d9d9;
}
</style>
