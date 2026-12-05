'use client';

import { useMemo, useState } from 'react';
import { useApp } from '../store';
import { SCHEMA_RECORDS } from '../data/schema';
import { toCSV, downloadText } from '../storage/csv';
import { Card, PageHead, Tag, Button, Empty } from '../components/ui';
import { api } from '../api/client';

const COLS = [
  ['date', '日期'], ['learner', '学员'], ['store', '门店'], ['persona', '客户人设'], ['scene', '场景'],
  ['turns', '轮数'], ['total', '总分'], ['d1', '产品知识'], ['d2', '需求挖掘'], ['d3', '异议处理'],
  ['d4', '成交引导'], ['d5', '合规表达'], ['redlineFlag', '红线'], ['passed', '通关'],
];

export default function Records() {
  const { records: all, cloudInfo, refreshCloud, removeRecord } = useApp();
  const [f, setF] = useState({ learner: '', store: '', persona: '', passed: '' });
  const [sortKey, setSortKey] = useState('date');
  const [desc, setDesc] = useState(true);
  const [msg, setMsg] = useState('');

  const markReviewed = (r: Record<string, string>) => {
    const id = String(r.recordId || r.id || '');
    void api.updateRecord(id, { data_status: '已复核' }).then(() => {
      setMsg(`已标记复核：${id}`); refreshCloud();
    }).catch((e: unknown) => setMsg(`标记失败：${e instanceof Error ? e.message : String(e)}`));
  };

  const rows = useMemo(() => {
    const filtered = all.filter((r) =>
      (!f.learner || (r.learner || '').includes(f.learner)) &&
      (!f.store || (r.store || '').includes(f.store)) &&
      (!f.persona || (r.persona || '').includes(f.persona)) &&
      (!f.passed || r.passed === f.passed));
    return [...filtered].sort((a, b) => {
      const av = sortKey === 'total' ? Number(a.total || 0) : String(a[sortKey] || '');
      const bv = sortKey === 'total' ? Number(b.total || 0) : String(b[sortKey] || '');
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return desc ? -cmp : cmp;
    });
  }, [all, f, sortKey, desc]);

  const onSort = (k: string) => { if (k === sortKey) setDesc(!desc); else { setSortKey(k); setDesc(true); } };
  const doExport = () => downloadText('雅迪陪练_训练成绩.csv', toCSV(rows, SCHEMA_RECORDS));

  return (
    <>
      <PageHead title="成绩明细" desc="手机 H5 写入、电脑管理后台读取（同一套接口 / 同一份数据）· 时间 / 学员 / 门店 / 人设 / 场景 / 总分 / 五维 / 红线 / 通关" extra={<div className="page-head-extra"><Button variant="ghost" onClick={refreshCloud}>刷新数据</Button><Button onClick={doExport}>导出 CSV</Button></div>} />
      <Card title="筛选与排序">
        <div className="filter-grid">
          <input placeholder="学员（模糊）" value={f.learner} onChange={(e) => setF({ ...f, learner: e.target.value })} />
          <input placeholder="门店（模糊）" value={f.store} onChange={(e) => setF({ ...f, store: e.target.value })} />
          <input placeholder="人设（模糊）" value={f.persona} onChange={(e) => setF({ ...f, persona: e.target.value })} />
          <select value={f.passed} onChange={(e) => setF({ ...f, passed: e.target.value })}>
            <option value="">通关：全部</option><option value="是">仅通关</option><option value="否">仅未通关</option>
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
            <option value="date">按日期排序</option><option value="total">按总分排序</option>
          </select>
          <Button variant="soft" onClick={() => setDesc(!desc)}>{desc ? '降序 ↓' : '升序 ↑'}</Button>
        </div>
        <p className="hint">共 {rows.length} 条记录（总 {all.length} 条）· 点击表头可排序 · 数据来源：{cloudInfo.connected ? '统一接口 / 共享数据层（手机 H5 与电脑后台合并去重）' : '本机记录 / CSV 导入（后端启动后自动切换）'}</p>
        {msg && <p className="hint">{msg}</p>}
      </Card>

      <Card>
        {rows.length === 0 ? <Empty text="暂无成绩记录。完成一轮训练并点「结束训练，生成报告」后，记录会自动出现在这里。" /> : (
          <div className="dt-scroll">
            <table className="simple-table">
              <thead><tr>{COLS.map(([k, label]) => (
                <th key={k} className="th-sort" onClick={() => onSort(k)}>{label}{sortKey === k ? (desc ? ' ↓' : ' ↑') : ''}</th>
              ))}<th>管理操作</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id || i}>
                    {COLS.map(([k]) => {
                      const v = r[k] ?? '';
                      if (k === 'passed') return <td key={k}><Tag tone={v === '是' ? 'green' : 'red'}>{v || '—'}</Tag></td>;
                      if (k === 'redlineFlag') return <td key={k}><Tag tone={v === '有' ? 'red' : 'gray'}>{v || '—'}</Tag></td>;
                      if (k === 'total') return <td key={k}><b className={Number(v) >= 80 ? 'score-good' : 'score-bad'}>{v}</b></td>;
                      return <td key={k}>{v || <span className="muted">—</span>}</td>;
                    })}
                    <td key="ops" style={{ whiteSpace: 'nowrap' }}>
                      <button className="btn btn-ghost" style={{ padding: '3px 8px', fontSize: 11, marginRight: 6 }} onClick={() => markReviewed(r)}>标记复核</button>
                      <button className="btn btn-ghost" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => { if (window.confirm('确认删除这条成绩？该操作会同步删除共享数据层中的记录。')) removeRecord(r); }}>删除</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
