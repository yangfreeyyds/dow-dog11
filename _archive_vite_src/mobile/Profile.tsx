import { useEffect, useState } from 'react';
import type { ApiRecord, HealthInfo } from '../api/client';
import type { Profile } from './storage';

export default function ProfilePage({
  profile, onSaveProfile, records, recordsSource, pendingCount, onRefresh, onRetry, health, syncMsg,
}: {
  profile: Profile;
  onSaveProfile: (p: Profile) => void;
  records: ApiRecord[];
  recordsSource: string;
  pendingCount: number;
  onRefresh: () => void;
  onRetry: () => void;
  health: HealthInfo | null;
  syncMsg: string;
}) {
  const [form, setForm] = useState<Profile>(profile);
  const [tip, setTip] = useState('');
  useEffect(() => { setForm(profile); }, [profile]);
  const set = (k: keyof Profile, v: string) => { setForm((f) => ({ ...f, [k]: v })); setTip(''); };

  const copyCSV = async () => {
    const lines = ['记录ID,学员,门店,人设,场景,难度,轮次,总分,通关,红线,时间'];
    records.forEach((r) => lines.push([
      r.record_id, r.guide_name || '', r.store_name || '', r.persona_id, r.scene_id,
      String(r.difficulty), String(r.turns), String(r.total_score), r.passed ? '是' : '否',
      (r.red_lines_json || []).join('|'), String(r.created_at || ''),
    ].join(',')));
    const text = lines.join('\n');
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement('textarea');
        ta.value = text; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); document.body.removeChild(ta);
      }
      setTip('成绩 CSV 已复制到剪贴板');
    } catch { setTip('复制失败，可到电脑后台导出 CSV'); }
  };

  return (
    <div className="m-page">
      <section className="m-card">
        <h3 className="m-title">学员 / 门店（填一次，自动带入每条成绩）</h3>
        {([
          ['storeId', '门店编号', '如 YD01'],
          ['storeName', '门店名称', '以门店实际名称为准'],
          ['guideId', '学员编号', '如 G003'],
          ['guideName', '学员姓名', '导购本人姓名'],
        ] as [keyof Profile, string, string][]).map(([key, label, ph]) => (
          <div className="m-formrow" key={key}>
            <span className="m-label">{label}</span>
            <input className="m-finput" value={form[key]} onChange={(e) => set(key, e.target.value)} placeholder={ph} />
          </div>
        ))}
        <button className="m-btn-red" style={{ marginTop: 14 }} onClick={() => { onSaveProfile(form); setTip('已保存到本手机'); }}>保存</button>
        <p className="m-sub" style={{ marginTop: 10 }}>不编造门店名；留空则成绩记为「待补充」。</p>
        {tip && <p className="m-sub">{tip}</p>}
      </section>

      <section className="m-card">
        <div className="m-row"><h3 className="m-title">成绩记录</h3><span className="m-tag-gray">{recordsSource}</span></div>
        {pendingCount > 0 && <div className="m-notice">有 {pendingCount} 条未同步到共享数据层，点下方「重试同步」。</div>}
        {records.length === 0 && <div className="m-empty">暂无成绩，去练一轮吧</div>}
        {records.slice(0, 50).map((r) => (
          <div className="m-rec" key={r.record_id}>
            <div className="m-row">
              <b>{r.persona_id} · {r.scene_id}</b>
              <span className={r.passed ? 'm-green' : 'm-red'}>{r.total_score}分</span>
            </div>
            <span className="m-sub">{String(r.created_at || '').slice(0, 19).replace('T', ' ')} · {r.guide_name || '待补充'} · {r.store_name || '待补充'}</span>
          </div>
        ))}
      </section>

      <div className="m-row">
        <button className="m-btn-ghost" style={{ flex: 1, marginRight: 10 }} onClick={onRefresh}>刷新</button>
        <button className="m-btn-ghost" style={{ flex: 1 }} onClick={onRetry}>重试同步</button>
      </div>
      <button className="m-btn-ghost" style={{ marginTop: 12 }} onClick={() => void copyCSV()}>复制成绩 CSV 到剪贴板</button>

      <section className="m-card" style={{ marginTop: 16 }}>
        <p className="m-sub">{syncMsg}</p>
        <p className="m-sub">接口：{health ? (health.source === 'cloud' ? '共享云数据库已连通' : '本地持久层（云端恢复后自动回补）') : '正在检测…'}</p>
        <a className="m-link" href="?view=admin">切换到电脑管理后台 →</a>
      </section>
      <p className="m-footer">原型，非雅迪官方系统 · 手机 H5 与电脑后台共用同一套接口与数据</p>
    </div>
  );
}
