<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app';
import { bootstrap } from './store';

onLaunch(() => {
  bootstrap();
});
</script>

<style>
page {
  height: 100%;
  background: #f4f5f7;
  color: #1a1a1a;
  font-size: 28rpx;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

.page {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.scroll {
  flex: 1;
  min-height: 0;
}

/* uni-scroll-view 默认 content-box：自身 100% 宽再叠加内边距会溢出视口，必须改 border-box */
uni-scroll-view,
.scroll {
  box-sizing: border-box;
}

.pad {
  padding: 24rpx 24rpx 40rpx;
}

.card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 2rpx 12rpx rgba(0, 0, 0, 0.04);
}

.title {
  font-size: 32rpx;
  font-weight: 700;
  color: #111;
}

.sub {
  font-size: 24rpx;
  color: #8a8a8a;
  margin-top: 8rpx;
}

.notice {
  background: #fff4f4;
  border: 2rpx solid #ffd6d8;
  color: #b3000d;
  border-radius: 16rpx;
  padding: 18rpx 22rpx;
  font-size: 24rpx;
  margin-bottom: 20rpx;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.btn-red {
  background: #e60012;
  color: #fff;
  border-radius: 999rpx;
  height: 92rpx;
  line-height: 92rpx;
  text-align: center;
  font-size: 32rpx;
  font-weight: 700;
}

.btn-ghost {
  background: #fff;
  color: #333;
  border: 2rpx solid #e0e0e0;
  border-radius: 999rpx;
  height: 88rpx;
  line-height: 88rpx;
  text-align: center;
  font-size: 30rpx;
}

.btn-row {
  display: flex;
  gap: 20rpx;
}

.btn-row > view {
  flex: 1;
}

.tag {
  background: #e60012;
  color: #fff;
  font-size: 22rpx;
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
}

.tag-gray {
  background: #f0f0f0;
  color: #666;
  font-size: 22rpx;
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
}

.red {
  color: #e60012;
}

.green {
  color: #0a8f3c;
}

.empty {
  text-align: center;
  color: #999;
  padding: 80rpx 0;
  font-size: 26rpx;
}

.footer {
  text-align: center;
  color: #aaa;
  font-size: 22rpx;
  padding: 30rpx 0 10rpx;
}
</style>
