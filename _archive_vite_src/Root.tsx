/**
 * 单页双端入口：一个网址，按设备自动选择外壳。
 *  - 手机（安卓 / 苹果）或小屏 → 手机 H5（陪练大厅 / 对话训练 / 评分报告 / 我的）
 *  - 电脑 → 管理后台（总览 / 成绩 / 知识库 / 门店资料 / 系统同步 + 导购端演示模式）
 *  - 可用 ?view=mobile / ?view=admin 强制切换，方便电脑上预览 H5、手机上打开后台。
 * 两端调用同一套 /api/* 接口，共用同一个共享云数据库。
 */
import { AppProvider } from './store';
import App from './App';
import MobileApp from './mobile/MobileApp';

function detectView(): 'mobile' | 'admin' {
  const forced = new URLSearchParams(window.location.search).get('view');
  if (forced === 'mobile') return 'mobile';
  if (forced === 'admin') return 'admin';
  const ua = navigator.userAgent || '';
  const isPhone = /Android|iPhone|iPod|Windows Phone|Mobile/i.test(ua) && !/iPad|Tablet/i.test(ua);
  const narrow = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 820px)').matches;
  return isPhone || narrow ? 'mobile' : 'admin';
}

export default function Root() {
  const view = detectView();
  if (view === 'mobile') return <MobileApp />;
  return <AppProvider><App /></AppProvider>;
}
