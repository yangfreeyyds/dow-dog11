'use client';

import { useApp } from '../store';
import { DIMENSIONS } from '../config';
import { Card, PageHead, Tag, Button, Empty } from '../components/ui';

export default function Dashboard() {
  const { records: rows, navigate, cloudInfo } = useApp();
  const hasData = rows.length > 0;
  const num = (r: Record<string, string>, k: string) => Number(r[k] || 0) || 0;

  const avg = hasData ? Math.round(rows.reduce((a, r) => a + num(r, 'total'), 0) / rows.length) : 0;
  const passed = hasData ? rows.filter((r) => r.passed === '是').length : 0;
  const redlines = hasData ? rows.filter((r) => r.redlineFlag === '有').length : 0;
  const dimAvg = DIMENSIONS.map((d, i) => {
    if (!hasData) return [16, 14, 15, 13, 17][i];
    const key = ['d1', 'd2', 'd3', 'd4', 'd5'][i];
    return Math.round(rows.reduce((a, r) => a + num(r, key), 0) / rows.length);
  });

  return (
    <>
      <PageHead title="总览驾驶舱" desc="电脑管理后台 · 手机 H5 完成训练并经统一接口写入共享数据，电脑端实时查看" extra={<Button onClick={() => navigate('hall')}>导购端演示</Button>} />
      {!hasData && <div className="notice notice-amber">当前无真实训练记录，下方图表为 <b>示例数据</b>；完成一次训练后自动切换为真实统计。</div>}

      <div className="stat-grid">
        <Card className="stat"><div className="stat-label">训练场次</div><div className="stat-value">{rows.length}</div><div className="stat-foot">次完整陪练</div></Card>
        <Card className="stat"><div className="stat-label">平均总分</div><div className="stat-value">{avg}</div><div className="stat-foot">满分 100</div></Card>
        <Card className="stat"><div className="stat-label">通关率</div><div className="stat-value">{hasData ? Math.round((passed / rows.length) * 100) : 0}<span className="stat-unit">%</span></div><div className="stat-foot">≥80 且无红线</div></Card>
        <Card className="stat"><div className="stat-label">触发红线</div><div className="stat-value stat-red">{redlines}</div><div className="stat-foot">次违规表达</div></Card>
      </div>

      <div className="two-col">
        <Card title="五维平均分" extra={<Tag tone="amber">{hasData ? '真实统计' : '示例数据'}</Tag>}>
          <div className="bars">
            {DIMENSIONS.map((d, i) => (
              <div className="bar-row" key={d}>
                <span className="bar-label">{d}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(dimAvg[i] / 20) * 100}%` }} /></div>
                <span className="bar-value">{dimAvg[i]}/20</span>
              </div>
            ))}
          </div>
          <p className="hint">弱项阈值：任一维 &lt;12 分推荐对应剧本重练。</p>
        </Card>

        <Card title="最近训练" extra={<Button variant="ghost" onClick={() => navigate('records')}>查看全部</Button>}>
          {rows.length === 0 ? <Empty text="还没有训练记录，先去陪练大厅开一轮。" /> : (
            <div className="recent-list">
              {rows.slice(0, 5).map((r, i) => (
                <div className="recent-item" key={i}>
                  <div><b>{r.persona}</b> · {r.scene}</div>
                  <div className="muted">{r.date} · {r.learner || '未填学员'} · {r.turns} 轮</div>
                  <div className={r.passed === '是' ? 'score-good' : 'score-bad'}>{r.total} 分 {r.passed === '是' ? '通关' : '未通关'}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="本期范围" >
        <div className="scope-grid">
          <div><Tag tone="green">已实现</Tag><span>选人设 → 多轮对话 → 五维评分 → 报告 → 成绩入库</span></div>
          <div><Tag tone="green">已接入</Tag><span>统一 REST 后端 + 共享云数据库（手机 H5 + 电脑后台同一套接口）；本期未做登录与多门店权限</span></div>
          <div><Tag tone="gray">二期</Tag><span>语音 ASR/TTS、数字人、登录与多门店权限、排行榜</span></div>
          <div><Tag tone="amber">占位</Tag><span>车型参数、价格、续航、质保、上牌门店资料（不编造，待门店确认）</span></div>
        </div>
      </Card>
    </>
  );
}
