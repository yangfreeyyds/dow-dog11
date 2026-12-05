'use client';

import { useApp } from '../store';
import { Card, PageHead, Tag, Button, Empty } from '../components/ui';
import { downloadText } from '../storage/csv';

export default function ReportPage() {
  const { report, navigate, setSession, setMessages } = useApp();

  if (!report) {
    return (
      <>
        <PageHead title="评分报告" desc="结束训练后自动生成五维评分报告" />
        <Card><Empty text="还没有报告。先去陪练大厅开一轮，结束时点「结束训练，生成报告」。" /><div className="center"><Button onClick={() => navigate('hall')}>去陪练大厅</Button></div></Card>
      </>
    );
  }

  const again = () => { setSession(null); setMessages([]); navigate('train'); };
  const exportJson = () => downloadText('雅迪陪练_评分报告.json', JSON.stringify(report, null, 2), 'application/json;charset=utf-8');
  const dimTone = (s: number) => (s >= 17 ? 'green' : s >= 13 ? 'amber' : 'red');

  return (
    <>
      <PageHead title="评分报告" desc={`本轮：人设 ${report.meta.personaId}（${report.meta.personaName}） / 场景 ${report.meta.sceneId}（${report.meta.sceneName}） / 共 ${report.meta.turns} 轮`}
        extra={<Button variant="ghost" onClick={exportJson}>导出报告 JSON</Button>} />

      <div className="report-top">
        <Card className="total-card">
          <div className="total-label">总分</div>
          <div className={`total-value ${report.passed ? 'score-good' : 'score-bad'}`}>{report.totalScore}<span>/100</span></div>
          <div className="total-tags">
            <Tag tone={report.passed ? 'green' : 'red'}>{report.passed ? '通关' : '未通关'}</Tag>
            <Tag tone={report.redLines.length ? 'red' : 'gray'}>{report.redLines.length ? `红线 ${report.redLines.length} 项` : '无红线'}</Tag>
            <Tag tone="gray">{report.meta.minutes} 分钟</Tag>
          </div>
          <p className="hint">通关口径：总分 ≥80 且无红线；任一维 &lt;12 推荐对应剧本重练。</p>
        </Card>

        <Card title="一、总分与五维" extra={<span className="muted">每维 20 分 · 四档锚点 17-20 / 13-16 / 8-12 / 0-7</span>}>
          <div className="dt-scroll">
            <table className="simple-table">
              <thead><tr><th>维度</th><th>得分</th><th>一句话判据</th></tr></thead>
              <tbody>
                {report.dimensions.map((d) => (
                  <tr key={d.key}>
                    <td><b>{d.key}</b></td>
                    <td><Tag tone={dimTone(d.score)}>{d.score}/20</Tag></td>
                    <td>{d.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {report.redLines.length > 0 && (
        <Card className="redline-card" title="⚠ 合规红线（标红）">
          <div className="redline-list">{report.redLines.map((r, i) => <div key={i} className="redline-item">{r}</div>)}</div>
          <p className="hint">按硬扣分规则：出现一次越权承诺，合规表达记 0–5 分、总分不超过 60，判定不通过。正确说法以合同、保修卡、官方政策与当地交管规定为准。</p>
        </Card>
      )}

      <Card title="二、做得好的 2 点">
        <ol className="nice-list">{report.strengths.map((s, i) => <li key={i}>{s}</li>)}</ol>
      </Card>

      <Card title="三、问题清单">
        <div className="dt-scroll">
          <table className="simple-table">
            <thead><tr><th>类型</th><th>导购原话或缺失环节</th><th>为什么是问题</th><th>正确说法</th></tr></thead>
            <tbody>
              {report.problems.map((p, i) => {
                const cells = p.split('｜');
                while (cells.length < 4) cells.push('—');
                return (
                  <tr key={i} className={cells[0] === '违规' ? 'row-red' : ''}>
                    <td><Tag tone={cells[0] === '违规' ? 'red' : cells[0] === '漏问' || cells[0] === '答漏' ? 'amber' : 'gray'}>{cells[0]}</Tag></td>
                    <td>{cells[1]}</td><td>{cells[2]}</td><td>{cells[3]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {(report.qaChecks?.length || 0) > 0 && (
        <Card title="知识问答核对（来自知识库问答对）" extra={<span className="muted">顾客问过的每一条，对照标准答案要点</span>}>
          <div className="dt-scroll">
            <table className="simple-table">
              <thead><tr><th>顾客问题</th><th>覆盖度</th><th>答到的要点</th><th>漏掉的要点</th><th>标准答案</th></tr></thead>
              <tbody>
                {(report.qaChecks || []).map((c) => (
                  <tr key={c.id} className={c.coverage < 0.5 ? 'row-red' : ''}>
                    <td><b>{c.question}</b>{c.category && <div className="muted">{c.category}</div>}</td>
                    <td><Tag tone={c.coverage >= 0.6 ? 'green' : c.coverage >= 0.5 ? 'amber' : 'red'}>{Math.round(c.coverage * 100)}%</Tag></td>
                    <td>{c.hit.join('、') || '—'}</td>
                    <td>{c.miss.join('、') || '—'}</td>
                    <td>{c.standard}{c.ref && <div className="muted">出处：{c.ref}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">覆盖度按问答对的「匹配关键词」是否出现在你随后的回答里计算；低于 50% 会在问题清单里列一条「答漏」。</p>
        </Card>
      )}

      <div className="two-col">
        <Card title="四、三句改进话术（可照说）">
          <ol className="script-list">{report.improvedScripts.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </Card>
        <Card title={`五、弱项专项：${report.weaknessFocus.name}`} extra={<Tag tone="amber">3 个必问/必讲要点</Tag>}>
          <ol className="nice-list">{report.weaknessFocus.points.map((p, i) => <li key={i}>{p}</li>)}</ol>
        </Card>
      </div>

      <Card title="六、下一步">
        <div className="next-box">
          <div className="next-line">{report.nextSteps.map((s, i) => <p key={i}>{s}</p>)}</div>
          <div className="recommend"><b>推荐重练：</b>{report.recommendTraining}</div>
        </div>
        <div className="report-actions">
          <Button onClick={again}>再练一次（同人设同场景）</Button>
          <Button variant="ghost" onClick={() => navigate('hall')}>返回大厅</Button>
          <Button variant="soft" onClick={() => navigate('records')}>查看成绩后台</Button>
        </div>
      </Card>
    </>
  );
}
