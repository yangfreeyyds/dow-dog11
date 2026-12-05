'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, type RagHealth, type RagMode, type RagSearchData } from '../api/client';
import { Button, Card, Tag } from './ui';

const MODES: { value: RagMode; label: string; hint: string }[] = [
  { value: 'hybrid', label: '混合', hint: '向量 + 知识图谱，兼顾语义相似与实体关系' },
  { value: 'naive', label: '纯向量', hint: '只按语义相似度召回原文片段，最快' },
  { value: 'local', label: '局部', hint: '围绕命中实体展开，适合问「某个客户/场景」' },
  { value: 'global', label: '全局', hint: '围绕实体间关系归纳，适合问「整体规则」' },
];

const EXAMPLES = [
  '顾客要求保证续航一百公里，导购该怎么回答？',
  '电池是不是终身免费换？',
  'P03 小陈的核心需求和典型异议是什么？',
  '合规表达这一维怎么评分，红线怎么判？',
  '门店的质保年限现在有数据吗？',
];

interface SearchState {
  loading: boolean;
  error: string;
  ms: number;
  data: RagSearchData | null;
}

export function RagPanel() {
  const [health, setHealth] = useState<RagHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<RagMode>('hybrid');
  const [search, setSearch] = useState<SearchState>({ loading: false, error: '', ms: 0, data: null });
  const [answer, setAnswer] = useState<{ loading: boolean; error: string; text: string; ms: number }>({
    loading: false, error: '', text: '', ms: 0,
  });
  const [reindexing, setReindexing] = useState(false);
  const [notice, setNotice] = useState('');

  const loadHealth = useCallback(() => {
    setHealthLoading(true);
    api.ragHealth()
      .then((r) => setHealth(r.rag))
      .catch((e) => setHealth({ ready: false, message: e instanceof Error ? e.message : String(e) }))
      .finally(() => setHealthLoading(false));
  }, []);

  useEffect(() => { loadHealth(); }, [loadHealth]);

  const runSearch = async (q = query) => {
    const text = q.trim();
    if (!text) return;
    setQuery(text);
    setSearch({ loading: true, error: '', ms: 0, data: null });
    setAnswer({ loading: false, error: '', text: '', ms: 0 });
    try {
      const r = await api.ragSearch(text, mode, 8);
      setSearch({ loading: false, error: '', ms: r.ms, data: r.data });
    } catch (e) {
      setSearch({ loading: false, error: e instanceof Error ? e.message : String(e), ms: 0, data: null });
    }
  };

  const runAsk = async () => {
    const text = query.trim();
    if (!text) return;
    setAnswer({ loading: true, error: '', text: '', ms: 0 });
    try {
      const r = await api.ragAsk(text, mode, 8);
      setAnswer({ loading: false, error: '', text: r.answer, ms: r.ms });
    } catch (e) {
      setAnswer({ loading: false, error: e instanceof Error ? e.message : String(e), text: '', ms: 0 });
    }
  };

  const reindex = async (reset: boolean) => {
    setReindexing(true);
    setNotice('');
    try {
      const r = await api.ragReindex({ reset });
      setNotice(`${r.message}。全量入库约需数十分钟，完成后点击「刷新状态」查看索引规模。`);
    } catch (e) {
      setNotice(`重建失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setReindexing(false);
    }
  };

  const entities = search.data?.data?.entities || [];
  const relations = search.data?.data?.relationships || [];
  const chunks = search.data?.data?.chunks || [];

  return (
    <Card
      title="语义检索（RAG-Anything）"
      extra={
        <div className="row-gap">
          <Button variant="ghost" onClick={loadHealth} disabled={healthLoading}>刷新状态</Button>
          <Button variant="soft" onClick={() => reindex(false)} disabled={reindexing}>增量重建索引</Button>
          <Button variant="ghost" onClick={() => reindex(true)} disabled={reindexing} title="清空向量库后全量重新入库">全量重建</Button>
        </div>
      }
    >
      {/* 引擎状态 */}
      <div className="rag-status">
        {healthLoading ? (
          <span className="muted">正在检测检索引擎…</span>
        ) : health?.ready ? (
          <>
            <Tag tone="green">引擎就绪</Tag>
            <span className="muted">
              {health.framework} · 向量 {health.embedding?.model}（{health.embedding?.dim} 维）· 生成 {health.chat?.model}
            </span>
            {health.index && (
              <span className="muted">
                索引：{String(health.index.entities ?? '—')} 实体 / {String(health.index.relations ?? '—')} 关系 /{' '}
                {String(health.index.documents ?? '—')} 文档
              </span>
            )}
          </>
        ) : (
          <>
            <Tag tone="amber">引擎未就绪</Tag>
            <span className="muted">{health?.message || 'RAG 服务未启动'}</span>
          </>
        )}
      </div>
      {notice && <p className="rag-notice">{notice}</p>}

      {/* 提问区 */}
      <div className="rag-ask">
        <input
          className="rag-input"
          value={query}
          placeholder="用大白话问知识库，例如：顾客要保证续航一百公里怎么办"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void runSearch(); }}
        />
        <select className="rag-mode" value={mode} onChange={(e) => setMode(e.target.value as RagMode)} title={MODES.find((m) => m.value === mode)?.hint}>
          {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
        <Button onClick={() => runSearch()} disabled={search.loading || !query.trim()}>
          {search.loading ? '检索中…' : '检索'}
        </Button>
        <Button variant="soft" onClick={runAsk} disabled={answer.loading || !query.trim()}>
          {answer.loading ? '生成中…' : '检索并回答'}
        </Button>
      </div>

      <div className="rag-examples">
        <span className="muted">试试：</span>
        {EXAMPLES.map((q) => (
          <button key={q} type="button" className="chip" onClick={() => runSearch(q)}>{q}</button>
        ))}
      </div>

      {search.error && <p className="rag-error">检索失败：{search.error}</p>}
      {answer.error && <p className="rag-error">回答失败：{answer.error}</p>}

      {answer.text && (
        <div className="rag-answer">
          <div className="rag-answer-head">
            <b>回答</b>
            <span className="muted">{answer.ms} ms</span>
          </div>
          <div className="rag-answer-body">{answer.text}</div>
          <p className="muted">
            回答只依据知识库检索到的内容生成；门店专属参数仍为占位，需门店确认后重建索引才会更新。
          </p>
        </div>
      )}

      {/* 检索结果 */}
      {search.data && (
        <div className="rag-result">
          <div className="rag-result-head">
            <b>命中原文片段（{chunks.length}）</b>
            <span className="muted">{search.ms} ms</span>
          </div>
          {chunks.length === 0 && <p className="muted">没有召回到原文片段，可换一种问法或切换检索模式。</p>}
          {chunks.map((c, i) => (
            <div key={c.chunk_id || i} className="rag-chunk">
              <div className="rag-chunk-src">{c.file_path || '知识库'}</div>
              <div className="rag-chunk-body">{c.content}</div>
            </div>
          ))}

          {entities.length > 0 && (
            <>
              <div className="rag-result-head"><b>相关实体（{entities.length}）</b></div>
              <div className="rag-entities">
                {entities.slice(0, 24).map((e, i) => (
                  <div key={`${e.entity_name}-${i}`} className="rag-entity">
                    <span className="rag-entity-name">{e.entity_name}</span>
                    {e.entity_type && <span className="rag-entity-type">{e.entity_type}</span>}
                    {e.description && <p>{String(e.description).slice(0, 220)}</p>}
                  </div>
                ))}
              </div>
            </>
          )}

          {relations.length > 0 && (
            <>
              <div className="rag-result-head"><b>实体关系（{relations.length}）</b></div>
              <ul className="rag-relations">
                {relations.slice(0, 20).map((r, i) => (
                  <li key={i}>
                    <b>{r.src_id}</b> → <b>{r.tgt_id}</b>
                    {r.description && <span className="muted"> · {String(r.description).slice(0, 160)}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
