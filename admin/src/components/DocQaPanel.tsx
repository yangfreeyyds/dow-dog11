'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type QaPair, type RagDoc, type RagTask } from '../api/client';
import { useApp } from '../store';
import { Button, Card, Tag } from './ui';
import type { Row } from '../types';

const STATUS_TABS = [
  { value: '待审核', label: '待审核' },
  { value: '已通过', label: '已通过' },
  { value: '已驳回', label: '已驳回' },
  { value: 'all', label: '全部' },
];

const TONE: Record<string, 'amber' | 'green' | 'red' | 'gray'> = {
  待审核: 'amber', 已通过: 'green', 已驳回: 'red',
};

const fmt = (n: number) => (n ? new Date(n * 1000).toLocaleString('zh-CN', { hour12: false }) : '—');

export function DocQaPanel() {
  const { setTable } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [docs, setDocs] = useState<RagDoc[]>([]);
  const [task, setTask] = useState<RagTask | null>(null);
  const [pairs, setPairs] = useState<QaPair[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('待审核');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [docSel, setDocSel] = useState<Set<string>>(new Set());
  const [perChunk, setPerChunk] = useState(3);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const loadDocs = useCallback(async () => {
    try {
      const r = await api.ragDocs();
      setDocs(r.docs);
      setTask(r.task);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const loadPairs = useCallback(async (st = status) => {
    try {
      const r = await api.ragQaList(st);
      setPairs(r.pairs);
      setCounts(r.counts);
      setTask(r.task);
      setSelected(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [status]);

  useEffect(() => { void loadDocs(); }, [loadDocs]);
  useEffect(() => { void loadPairs(status); }, [loadPairs, status]);

  // 任务运行中每 3 秒轮询一次
  useEffect(() => {
    if (!task?.parsing && !task?.generating) return;
    const t = setInterval(() => {
      void loadDocs();
      void loadPairs(status);
    }, 3000);
    return () => clearInterval(t);
  }, [task?.parsing, task?.generating, loadDocs, loadPairs, status]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setNotice('');
    setError('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(''); }
  };

  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    void run('upload', async () => {
      const r = await api.ragUploadDocs(list);
      setNotice(`已上传 ${r.saved.length} 个文件：${r.saved.join('、')}。点击「解析文档」开始解析。`);
      if (fileRef.current) fileRef.current.value = '';
    });
  };

  const parse = () => run('parse', async () => {
    const r = await api.ragParseDocs();
    setNotice(r.message);
    await loadDocs();
  });

  const generate = () => run('generate', async () => {
    const r = await api.ragGenerateQa([...docSel], perChunk);
    setNotice(r.message);
    await loadPairs(status);
  });

  const review = (action: 'approve' | 'reject' | 'delete') => run(action, async () => {
    const ids = [...selected];
    if (!ids.length) throw new Error('请先勾选问答对');
    const r = await api.ragQaReview(ids, action);
    setNotice(`已处理 ${r.changed} 条，剩余 ${r.total} 条`);
    await loadPairs(status);
  });

  const publish = () => run('publish', async () => {
    const r = await api.ragQaPublish([...selected]);
    setTable('qa', r.rows as Row[]);
    setNotice(`${r.message}（数据源：${r.source === 'cloud' ? '共享云数据库' : '本地持久层'}）。陪练下一轮即可用这些问答对出题与判分。`);
    await loadPairs(status);
  });

  const toggle = (set: Set<string>, id: string, fn: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    fn(next);
  };

  const allChecked = pairs.length > 0 && selected.size === pairs.length;
  const running = task?.parsing || task?.generating;

  return (
    <Card
      title="知识文档 → 问答对"
      extra={
        <div className="row-gap">
          <Button variant="ghost" onClick={() => { void loadDocs(); void loadPairs(status); }}>刷新</Button>
          <Button variant="soft" onClick={publish} disabled={busy !== '' || (counts['已通过'] || 0) === 0}>
            发布到导购QA{selected.size ? `（选中 ${selected.size}）` : `（已通过 ${counts['已通过'] || 0}）`}
          </Button>
        </div>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        上传门店资料（PDF / Word / Excel / CSV / Markdown / TXT）→ 自动解析分块 → 模型逐块生成顾客会问、导购要答的问答对
        → 人工审核 → 发布进「导购QA」表。发布后陪练会用这些问答对出题，并按标准答案判分。
        <b>模型只允许使用文档原文，文档没写的一律标注「以官方参数/门店政策为准」，不会替门店编参数。</b>
      </p>

      {/* 步骤 1：上传 + 解析 */}
      <div className="doc-step">
        <div className="doc-step-head"><b>① 上传并解析文档</b></div>
        <div className="row-gap">
          <input
            ref={fileRef}
            type="file"
            multiple
            accept=".pdf,.docx,.xlsx,.xlsm,.csv,.md,.txt"
            onChange={(e) => upload(e.target.files)}
            className="doc-file"
          />
          <Button variant="soft" onClick={parse} disabled={busy !== '' || !!running}>解析文档</Button>
          <Button variant="ghost" onClick={generate} disabled={busy !== '' || !!running || docs.length === 0}>
            生成问答对{docSel.size ? `（选中 ${docSel.size} 个文档）` : '（全部文档）'}
          </Button>
          <label className="muted">
            每块最多
            <select className="rag-mode" value={perChunk} onChange={(e) => setPerChunk(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} 条</option>)}
            </select>
          </label>
        </div>
        {docs.length === 0 ? (
          <p className="muted">还没有文档。上传后点击「解析文档」。</p>
        ) : (
          <table className="doc-table">
            <thead>
              <tr><th style={{ width: 34 }} /><th>文档</th><th>字数</th><th>分块</th><th>已生成</th><th>解析时间</th></tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={docSel.has(d.id)}
                      onChange={() => toggle(docSel, d.id, setDocSel)}
                    />
                  </td>
                  <td>{d.name}</td>
                  <td>{d.chars}</td>
                  <td>{d.chunks}</td>
                  <td>{d.pairs}</td>
                  <td className="muted">{fmt(d.parsedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 任务状态 */}
      {running && (
        <p className="rag-notice">
          {task?.parsing ? '正在解析文档…' : '正在生成问答对…'}（完成时间取决于文档量，请稍候）
        </p>
      )}
      {task?.error && <p className="rag-error">任务失败：{task.error}</p>}
      {task?.log?.length ? (
        <details className="doc-log">
          <summary className="muted">任务日志（{task.log.length} 行）</summary>
          <pre>{task.log.join('\n')}</pre>
        </details>
      ) : null}
      {notice && <p className="rag-notice">{notice}</p>}
      {error && <p className="rag-error">{error}</p>}

      {/* 步骤 2：审核 */}
      <div className="doc-step">
        <div className="doc-step-head">
          <b>② 审核问答对</b>
          <span className="muted">
            待审核 {counts['待审核'] || 0} · 已通过 {counts['已通过'] || 0} · 已驳回 {counts['已驳回'] || 0}
          </span>
        </div>
        <div className="row-gap" style={{ marginBottom: 8 }}>
          {STATUS_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`chip ${status === t.value ? 'chip-on' : ''}`}
              onClick={() => setStatus(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="row-gap" style={{ marginBottom: 8 }}>
          <label className="muted">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={(e) => setSelected(e.target.checked ? new Set(pairs.map((p) => p.id)) : new Set())}
            />{' '}
            全选（{selected.size}/{pairs.length}）
          </label>
          <Button variant="soft" onClick={() => review('approve')} disabled={busy !== '' || !selected.size}>通过</Button>
          <Button variant="ghost" onClick={() => review('reject')} disabled={busy !== '' || !selected.size}>驳回</Button>
          <Button variant="ghost" onClick={() => review('delete')} disabled={busy !== '' || !selected.size}>删除</Button>
        </div>

        {pairs.length === 0 ? (
          <p className="muted">当前筛选下没有问答对。</p>
        ) : (
          pairs.map((p) => (
            <div key={p.id} className="qa-item">
              <div className="qa-head">
                <input
                  type="checkbox"
                  checked={selected.has(p.id)}
                  onChange={() => toggle(selected, p.id, setSelected)}
                />
                <Tag tone={TONE[p.status] || 'gray'}>{p.status}</Tag>
                <Tag tone="gray">{p.category}</Tag>
                <b className="qa-q">{p.question}</b>
                <span className="muted">{p.id}</span>
              </div>
              <div className="qa-body">
                <p><b>标准答案：</b>{p.answer}</p>
                {p.similar && <p className="muted"><b>相似问法：</b>{p.similar}</p>}
                {p.keywords && <p className="muted"><b>匹配关键词：</b>{p.keywords}</p>}
                {p.action && <p className="muted"><b>建议动作：</b>{p.action}</p>}
                {p.redline && <p className="qa-red"><b>红线：</b>{p.redline}</p>}
                <p className="muted">
                  <b>出处：</b>{p.ref}
                  {p.handoff === '是' && <span className="qa-red"> · 建议转人工</span>}
                  {' · '}
                  <button type="button" className="link-btn" onClick={() => toggle(expanded, p.id, setExpanded)}>
                    {expanded.has(p.id) ? '收起原文' : '查看原文'}
                  </button>
                </p>
                {expanded.has(p.id) && <pre className="qa-source">{p.source}</pre>}
              </div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
