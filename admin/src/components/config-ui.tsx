'use client';

import React, { useState } from 'react';

/** 关键词 / 词条编辑器：回车或逗号添加，点 × 删除 */
export function ChipInput({
  label, values, onChange, placeholder, hint, tone,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  hint?: string;
  tone?: 'red';
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw.split(/[,，;；\n]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    parts.forEach((p) => { if (!next.includes(p)) next.push(p); });
    onChange(next);
    setDraft('');
  };
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="chips">
        {values.map((v, i) => (
          <span key={`${v}-${i}`} className={`chip ${tone === 'red' ? 'chip-red' : ''}`}>
            {v}
            <button type="button" className="chip-x" onClick={() => onChange(values.filter((_, j) => j !== i))} aria-label={`删除 ${v}`}>×</button>
          </span>
        ))}
        <input
          className="chip-input"
          value={draft}
          placeholder={placeholder || '输入后回车添加'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(draft); }
            else if (e.key === 'Backspace' && !draft && values.length) onChange(values.slice(0, -1));
          }}
          onBlur={() => { if (draft.trim()) add(draft); }}
        />
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

/** 多行文本 ↔ 字符串数组（每行一条） */
export function LinesField({
  label, values, onChange, placeholder, hint, rows = 4,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  hint?: string;
  rows?: number;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <textarea
        rows={rows}
        value={values.join('\n')}
        placeholder={placeholder || '每行一条'}
        onChange={(e) => onChange(e.target.value.split('\n'))}
      />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function NumberField({
  label, value, onChange, min, max, step = 1, hint, suffix,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  suffix?: string;
}) {
  return (
    <label className="field field-num">
      <span className="field-label">{label}</span>
      <span className="num-wrap">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        {suffix && <span className="num-suffix">{suffix}</span>}
      </span>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Switch({
  label, checked, onChange, hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <div className="field">
      <label className="switch">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="switch-track"><span className="switch-thumb" /></span>
        <span className="switch-label">{label}</span>
      </label>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

/** 多选：点选切换，用于绑定人设 / 压力测试 / 知识问答 */
export function MultiPick({
  label, options, values, onChange, hint, emptyText,
}: {
  label: string;
  options: { id: string; text: string }[];
  values: string[];
  onChange: (next: string[]) => void;
  hint?: string;
  emptyText?: string;
}) {
  const toggle = (id: string) => {
    onChange(values.includes(id) ? values.filter((v) => v !== id) : [...values, id]);
  };
  return (
    <div className="field">
      <span className="field-label">
        {label}
        <span className="muted">　已选 {values.length || '全部（未限制）'}</span>
      </span>
      {options.length ? (
        <div className="pick-list">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`pick ${values.includes(o.id) ? 'on' : ''}`}
              onClick={() => toggle(o.id)}
              title={o.text}
            >
              <b>{o.id}</b>
              <span>{o.text}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted">{emptyText || '暂无可选项'}</p>
      )}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

export function SectionTitle({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) {
  return <div className="cfg-section-title"><h4>{children}</h4>{extra && <div>{extra}</div>}</div>;
}

/** 单选下拉：用于绑定试卷、绑定课程、题目维度这类单值选择 */
export function SelectField({
  label, value, options, onChange, hint, placeholder,
}: {
  label: string;
  value: string;
  options: { id: string; text: string }[];
  onChange: (v: string) => void;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.text}</option>
        ))}
      </select>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

