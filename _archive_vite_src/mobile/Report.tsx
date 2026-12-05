import { DIMENSIONS, type MobileReport } from './engine';

export default function Report({
  report, syncText, onGoHall, onAgain,
}: {
  report: MobileReport | null;
  syncText: string;
  onGoHall: () => void;
  onAgain: () => void;
}) {
  if (!report) {
    return (
      <div className="m-page">
        <div className="m-empty">还没有报告，先去练一轮</div>
        <button className="m-btn-red" onClick={onGoHall}>去陪练大厅</button>
      </div>
    );
  }

  const dimList = DIMENSIONS.map((name) => {
    const score = report.dimensions[name] || 0;
    return { name, score, pct: score * 5, low: score < 13 };
  });

  return (
    <div className="m-page">
      <section className="m-card">
        <div className="m-row"><h3 className="m-title">本轮总分</h3><span className="m-tag-gray">{report.meta.personaName} · {report.meta.sceneName} · 难度{report.meta.difficulty} · {report.meta.turns}轮</span></div>
        <div className={`m-big ${report.passed ? 'm-green' : 'm-red'}`}>{report.totalScore}<span className="m-unit"> / 100</span></div>
        <div className={report.passed ? 'm-green' : 'm-red'}>{report.passed ? '通关 ✓（总分≥80 且无红线）' : '未通关（需专项重练）'}</div>
        {report.redLines.length > 0 && <p className="m-sub" style={{ marginTop: 10 }}>红线一票否决：总分封顶 60，合规表达记 0–5 分。</p>}
      </section>

      <section className="m-card">
        <h3 className="m-title">五维得分（各 20 分）</h3>
        {dimList.map((d) => (
          <div className="m-dimrow" key={d.name}>
            <span className="m-dimname">{d.name}</span>
            <div className="m-bar"><div className="m-fill" style={{ width: `${d.pct}%` }} /></div>
            <span className={`m-dimval ${d.low ? 'm-red' : ''}`}>{d.score}</span>
          </div>
        ))}
      </section>

      {report.redLines.length > 0 && (
        <section className="m-card">
          <h3 className="m-title m-red">⚠ 红线（千万别再说）</h3>
          {report.redLines.map((r) => <div className="m-redline" key={r}>· {r}</div>)}
        </section>
      )}

      <section className="m-card">
        <h3 className="m-title">做得好的 2 点</h3>
        {report.strengths.map((s) => <div className="m-li" key={s}>· {s}</div>)}
      </section>

      <section className="m-card">
        <h3 className="m-title">问题清单（维度 / 原话 / 问题 / 改法）</h3>
        {report.problems.map((p) => (
          <div className="m-prob" key={p.dim + p.issue}>
            <b>{p.dim}</b>
            <span className="m-sub">原话：{p.quote}</span>
            <span className="m-sub">问题：{p.issue}</span>
            <span className="m-sub">改法：{p.fix}</span>
          </div>
        ))}
      </section>

      <section className="m-card">
        <h3 className="m-title">三句能直接照着说的话</h3>
        {report.improvedScripts.map((s, i) => <div className="m-script" key={i}>{i + 1}. {s}</div>)}
      </section>

      <section className="m-card">
        <h3 className="m-title">弱项专项：{report.weaknessFocus.dimension}</h3>
        {report.weaknessFocus.points.map((p) => <div className="m-li" key={p}>· {p}</div>)}
      </section>

      <section className="m-card">
        <h3 className="m-title">推荐重练 / 下一步</h3>
        {report.recommendTraining.map((s) => <div className="m-li" key={s}>· {s}</div>)}
        <div className="m-divider" />
        {report.nextSteps.map((s) => <div className="m-li" key={s}>→ {s}</div>)}
      </section>

      <section className="m-card"><span className="m-sub">{syncText}</span></section>

      <div className="m-row">
        <button className="m-btn-ghost" style={{ flex: 1, marginRight: 10 }} onClick={onGoHall}>回大厅</button>
        <button className="m-btn-red" style={{ flex: 1 }} onClick={onAgain}>再练一次</button>
      </div>
      <p className="m-footer">原型，非雅迪官方系统 · 评分由本地确定性规则生成</p>
    </div>
  );
}
