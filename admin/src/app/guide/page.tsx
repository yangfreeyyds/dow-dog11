import { redirect } from 'next/navigation';

/** 导购端 H5 由 uni-app 构建后放入 public/guide/，这里把 /guide 导向其入口 */
export default function Page() {
  redirect('/guide/index.html');
}
