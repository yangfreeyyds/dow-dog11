<template>
  <view class="page">
    <scroll-view scroll-y class="scroll">
      <view class="pad">
        <view v-if="loading" class="empty">正在抽题…</view>
        <view v-else-if="error" class="notice">{{ error }}</view>

        <template v-else-if="paper">
          <view class="card">
            <view class="row">
              <text class="title">{{ paper.name }}</text>
              <text v-if="timeLeft !== null" class="tag" :class="{ warn: timeLeft < 60 }">{{ clock }}</text>
            </view>
            <view class="sub">
              共 {{ questions.length }} 题 · 及格 {{ paper.passScore }} 分
              <text v-if="course"> · {{ course.name }}</text>
            </view>
            <view class="dots">
              <view
                v-for="(q, i) in questions"
                :key="q.id"
                class="dot"
                :class="{ on: i === index, filled: answered(q) }"
                @click="index = i"
              >{{ i + 1 }}</view>
            </view>
          </view>

          <view v-if="current" class="card">
            <view class="row">
              <text class="tag-gray">{{ typeLabel(current) }}</text>
              <text class="sub">第 {{ index + 1 }} / {{ questions.length }} 题</text>
            </view>
            <view class="stem">{{ current.content }}</view>

            <!-- 选择 / 判断 -->
            <view v-if="current.type === 'choice' || current.type === 'judge'" class="opts">
              <view
                v-for="o in current.options || []"
                :key="o.id"
                class="opt"
                :class="{ on: isPicked(current.id, o.id) }"
                @click="pick(current, o.id)"
              >
                <text class="opt-id">{{ o.id }}</text>
                <text class="opt-text">{{ o.content }}</text>
              </view>
              <view v-if="current.multiple" class="sub">多选题：全部选对才满分</view>
            </view>

            <!-- 填空 -->
            <view v-else-if="current.type === 'blank'" class="blanks">
              <view v-for="b in current.blanks || []" :key="b.key" class="blank">
                <text class="sub">第 {{ b.key.replace('b', '') }} 空</text>
                <input
                  class="blank-input"
                  :value="blankValue(current.id, b.key)"
                  placeholder="请填写"
                  @input="setBlank(current.id, b.key, $event)"
                />
              </view>
            </view>

            <!-- 简答 -->
            <view v-else class="essay">
              <textarea
                class="essay-input"
                :value="textValue(current.id)"
                placeholder="请用一两句话作答"
                :maxlength="500"
                @input="setText(current.id, $event)"
              />
              <view class="sub">按要点命中情况给分</view>
            </view>

            <view class="btn-row" style="margin-top: 28rpx">
              <view v-if="index > 0" class="btn-ghost" @click="index -= 1">上一题</view>
              <view v-if="!isLast" class="btn-red" @click="index += 1">下一题</view>
              <view v-else class="btn-red" @click="askSubmit">交卷</view>
            </view>
          </view>

          <view class="btn-ghost" @click="askSubmit">提前交卷</view>
        </template>

        <view class="footer">考试由服务端判分；交卷后才知道答案与解析</view>
      </view>
    </scroll-view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { api } from '../../utils/api';
import { learnState, guideId, guideName, storeName } from '../../utils/learn-store';
import type { PublicQuestion, ExamStart } from '../../utils/learn-types';

const paperId = ref('');
const courseId = ref('');
const loading = ref(true);
const error = ref('');
const submitting = ref(false);
const paper = ref<ExamStart['paper'] | null>(null);
const course = ref<ExamStart['course']>(null);
const questions = ref<PublicQuestion[]>([]);
const attemptId = ref('');
const startedAt = ref('');
const index = ref(0);
const answers = ref<Record<string, unknown>>({});
const timeLeft = ref<number | null>(null);

let timer: ReturnType<typeof setInterval> | null = null;

onLoad((q) => {
  const params = (q || {}) as Record<string, string>;
  paperId.value = String(params.paperId || '');
  courseId.value = String(params.courseId || '');
  void start();
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});

async function start() {
  loading.value = true;
  error.value = '';
  try {
    const r = await api.examStart({ paperId: paperId.value, guideId: guideId() });
    attemptId.value = r.attemptId;
    startedAt.value = r.startedAt;
    paper.value = r.paper;
    course.value = r.course;
    questions.value = r.questions;
    index.value = 0;
    answers.value = {};
    if (r.paper.durationMinutes > 0) {
      timeLeft.value = r.paper.durationMinutes * 60;
      timer = setInterval(() => {
        if (timeLeft.value === null) return;
        timeLeft.value -= 1;
        if (timeLeft.value <= 0) {
          if (timer) clearInterval(timer);
          timer = null;
          void submit(true);
        }
      }, 1000);
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

const current = computed(() => questions.value[index.value]);
const isLast = computed(() => index.value >= questions.value.length - 1);
const clock = computed(() => {
  if (timeLeft.value === null) return '';
  const m = Math.floor(Math.max(0, timeLeft.value) / 60);
  const s = Math.max(0, timeLeft.value) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
});

const typeLabel = (q: PublicQuestion) => {
  if (q.type === 'judge') return '判断题';
  if (q.type === 'blank') return '填空题';
  if (q.type === 'text') return '简答题';
  return q.multiple ? '多选题' : '单选题';
};

const answered = (q: PublicQuestion) => {
  const a = answers.value[q.id];
  if (a === undefined || a === null || a === '') return false;
  if (Array.isArray(a)) return a.length > 0;
  if (typeof a === 'object') return Object.values(a as Record<string, string>).some((v) => String(v || '').trim());
  return true;
};

const unanswered = computed(() => questions.value.filter((q) => !answered(q)).length);

function isPicked(qid: string, oid: string): boolean {
  const a = answers.value[qid];
  if (Array.isArray(a)) return a.includes(oid);
  return a === oid;
}

function pick(q: PublicQuestion, oid: string) {
  if (q.multiple) {
    const cur = Array.isArray(answers.value[q.id]) ? (answers.value[q.id] as string[]) : [];
    answers.value = {
      ...answers.value,
      [q.id]: cur.includes(oid) ? cur.filter((x) => x !== oid) : [...cur, oid],
    };
  } else {
    answers.value = { ...answers.value, [q.id]: oid };
  }
}

const blankValue = (qid: string, key: string) => {
  const a = answers.value[qid];
  return a && typeof a === 'object' ? String((a as Record<string, string>)[key] || '') : '';
};

function setBlank(qid: string, key: string, e: unknown) {
  const detail = (e as { detail?: { value?: string } })?.detail;
  const cur = (answers.value[qid] && typeof answers.value[qid] === 'object')
    ? { ...(answers.value[qid] as Record<string, string>) } : {};
  cur[key] = String(detail?.value ?? '');
  answers.value = { ...answers.value, [qid]: cur };
}

const textValue = (qid: string) => String(answers.value[qid] ?? '');

function setText(qid: string, e: unknown) {
  const detail = (e as { detail?: { value?: string } })?.detail;
  answers.value = { ...answers.value, [qid]: String(detail?.value ?? '') };
}

function askSubmit() {
  if (submitting.value || !paper.value) return;
  const tip = unanswered.value > 0 ? `还有 ${unanswered.value} 题没答，确定交卷？` : '确定交卷？';
  uni.showModal({
    title: '交卷',
    content: tip,
    success: (r) => { if (r.confirm) void submit(false); },
  });
}

async function submit(auto: boolean) {
  if (submitting.value || !paper.value) return;
  submitting.value = true;
  if (timer) { clearInterval(timer); timer = null; }
  try {
    const r = await api.examSubmit({
      attemptId: attemptId.value,
      paperId: paper.value.id,
      answers: answers.value,
      guideId: guideId(),
      guideName: guideName(),
      storeName: storeName(),
      startedAt: startedAt.value,
    });
    learnState.lastResult = r.attempt;
    learnState.lastReview = r.review;
    learnState.loaded = false;
    uni.redirectTo({ url: `/pages/exam/result?attemptId=${encodeURIComponent(r.attempt.id)}` });
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
    submitting.value = false;
    if (auto) uni.showToast({ title: '到时自动交卷失败，请重试', icon: 'none' });
  }
}
</script>

<style scoped>
.dots {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 20rpx;
}

.dot {
  width: 56rpx;
  height: 56rpx;
  line-height: 56rpx;
  text-align: center;
  border-radius: 50%;
  background: #f0f0f0;
  color: #666;
  font-size: 24rpx;
}

.dot.filled {
  background: #ffe6e8;
  color: #b3000d;
}

.dot.on {
  background: #e60012;
  color: #fff;
  font-weight: 700;
}

.tag.warn {
  background: #b3000d;
}

.stem {
  font-size: 32rpx;
  line-height: 1.7;
  color: #111;
  margin-top: 20rpx;
  font-weight: 600;
}

.opts {
  margin-top: 24rpx;
}

.opt {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  border: 2rpx solid #e6e6e6;
  border-radius: 16rpx;
  padding: 22rpx;
  margin-bottom: 16rpx;
  background: #fff;
}

.opt.on {
  border-color: #e60012;
  background: #fff5f5;
}

.opt-id {
  width: 44rpx;
  height: 44rpx;
  line-height: 44rpx;
  text-align: center;
  border-radius: 50%;
  background: #f0f0f0;
  font-size: 24rpx;
  font-weight: 700;
  flex: none;
}

.opt.on .opt-id {
  background: #e60012;
  color: #fff;
}

.opt-text {
  font-size: 28rpx;
  line-height: 1.6;
  color: #222;
}

.blanks {
  margin-top: 24rpx;
}

.blank {
  margin-bottom: 20rpx;
}

.blank-input {
  border: 2rpx solid #e6e6e6;
  border-radius: 12rpx;
  padding: 18rpx 20rpx;
  font-size: 28rpx;
  background: #fff;
  margin-top: 8rpx;
}

.essay-input {
  width: 100%;
  box-sizing: border-box;
  border: 2rpx solid #e6e6e6;
  border-radius: 12rpx;
  padding: 18rpx 20rpx;
  font-size: 28rpx;
  min-height: 180rpx;
  background: #fff;
  margin-top: 24rpx;
}
</style>
