'use client';

import React, { useMemo, useState } from 'react';
import type { Row, TableSchema } from '../types';
import { rowsFromCSV, toCSV, downloadText } from '../storage/csv';
import { Button, Empty, Modal, Field } from './ui';

const PK_PREFIX: Record<string, string> = {
  vehicles: 'CL', qa: 'QA', personas: 'P', scenes: 'S', pressures: 'PT',
  scoreRules: 'PS', records: 'R', storeInfo: 'SI',
};

export function DataTable({ schema, rows, onChange }: {
  schema: TableSchema; rows: Row[]; onChange: (rows: Row[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<Row>({});
  const [pending, setPending] = useState<{ rows: Row[]; warnings: string[] } | null>(null);
  const [notice, setNotice] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(q)));
  }, [rows, query]);

  const openNew = () => {
    const empty: Row = {};
    schema.columns.forEach((c) => (empty[c.key] = c.key === 'status' ? '示例' : ''));
    setDraft(empty); setEditing(-1);
  };
  const openEdit = (index: number) => { setDraft({ ...rows[index] }); setEditing(index); };
  const saveDraft = () => {
    const next = [...rows];
    if (editing === -1) {
      if (!draft[schema.pk]) draft[schema.pk] = `${PK_PREFIX[schema.id] || 'X'}${String(Date.now()).slice(-5)}`;
      next.unshift(draft);
    } else if (editing !== null) next[editing] = draft;
    onChange(next); setEditing(null);
  };
  const remove = (index: number) => { onChange(rows.filter((_, i) => i !== index)); };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPending(rowsFromCSV(String(reader.result || ''), schema, '示例'));
    reader.onerror = () => setNotice(['文件读取失败，请重试']);
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };
  const applyImport = (mode: 'replace' | 'append') => {
    if (!pending) return;
    const incoming = pending.rows;
    const merged = mode === 'replace' ? incoming : [...rows, ...incoming];
    onChange(merged);
    setNotice([`已${mode === 'replace' ? '替换' : '追加'} ${incoming.length} 行`, ...pending.warnings]);
    setPending(null);
  };
  const doExport = () => downloadText(`${schema.name}.csv`, toCSV(rows, schema));

  return (
    <div className="datatable">
      <div className="dt-toolbar">
        <input className="dt-search" placeholder={`搜索${schema.name}…`} value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="dt-count">共 {rows.length} 行{query ? ` / 命中 ${filtered.length}` : ''}</span>
        <label className="btn btn-soft file-btn">
          选择 CSV
          <input type="file" accept=".csv,text/csv,.txt" onChange={onFile} hidden />
        </label>
        <Button variant="ghost" onClick={doExport}>导出 CSV</Button>
        <Button onClick={openNew}>新增一行</Button>
      </div>

      {pending && (
        <div className="notice notice-amber">
          <div>解析到 <b>{pending.rows.length}</b> 行。选择导入方式（默认 UTF-8-SIG，缺列已自动补空）：</div>
          <div className="notice-actions">
            <Button onClick={() => applyImport('replace')}>替换当前表</Button>
            <Button variant="ghost" onClick={() => applyImport('append')}>追加到当前表</Button>
            <Button variant="soft" onClick={() => setPending(null)}>取消</Button>
          </div>
          {pending.warnings.length > 0 && <ul className="warn-list">{pending.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
        </div>
      )}
      {notice.length > 0 && (
        <div className="notice notice-ok">
          {notice.map((n, i) => <div key={i}>{n}</div>)}
          <button className="icon-btn" onClick={() => setNotice([])}>✕</button>
        </div>
      )}
      {schema.note && <div className="dt-note">说明：{schema.note}</div>}

      {rows.length === 0 ? <Empty text="暂无数据。可点「选择 CSV」导入，或「新增一行」手工录入。" /> : (
        <div className="dt-scroll">
          <table className="dt-table">
            <thead><tr>
              <th className="dt-op">操作</th>
              {schema.columns.map((c) => <th key={c.key} style={{ minWidth: c.width || 130 }}>{c.label}</th>)}
            </tr></thead>
            <tbody>
              {filtered.map((row) => {
                const index = rows.indexOf(row);
                return (
                  <tr key={`${row[schema.pk] || index}-${index}`}>
                    <td className="dt-op">
                      <button className="link-btn" onClick={() => openEdit(index)}>编辑</button>
                      <button className="link-btn danger" onClick={() => remove(index)}>删除</button>
                    </td>
                    {schema.columns.map((c) => {
                      const v = row[c.key] ?? '';
                      const isStatus = c.key === 'status';
                      return (
                        <td key={c.key} title={v}>
                          {isStatus && v ? <span className={`tag ${/示例|待|默认/.test(v) ? 'tag-amber' : 'tag-green'}`}>{v}</span>
                            : <span className="cell">{v || <span className="muted">—</span>}</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing !== null && (
        <Modal title={editing === -1 ? `新增${schema.name}记录` : `编辑${schema.name}记录`} onClose={() => setEditing(null)} wide>
          <div className="form-grid">
            {schema.columns.map((c) => (
              <Field key={c.key} label={c.label} value={draft[c.key] ?? ''}
                onChange={(v) => setDraft((d) => ({ ...d, [c.key]: v }))}
                multiline={(c.width || 0) >= 200} placeholder="待补充（以官方/门店为准）" />
            ))}
          </div>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setEditing(null)}>取消</Button>
            <Button onClick={saveDraft}>保存</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
