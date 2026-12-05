'use client';

import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { Card, PageHead, Tag, Button, Field, Modal } from '../components/ui';
import { ChipInput, LinesField, NumberField, SectionTitle } from '../components/config-ui';
import { DEFAULT_GLOBAL_RULES } from '../config/defaults';
import { DIM_KEYS } from '../types/config';
import type { GlobalRules, RedlineTerm, FiveQuestion } from '../types/config';

export default function GlobalRulesView() {
  const [rules, setRules] = useState<GlobalRules | null>(null);
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const load = () => {
    setLoading(true);
    api.getConfig()
      .then((r) => { setRules(r.rules); setSource(r.source); setDirty(false); setErr(''); })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const patch = (p: Partial<GlobalRules>) => {
    setRules((r) => (r ? { ...r, ...p } : r));
    setDirty(true);
    setMsg('');
  };

  const save = () => {
    if (!rules) return;
    setSaving(true);
    setErr('');
    api.putConfig(rules)
      .then((r) => {
        setRules(r.rules);
        setSource(r.source);
        setDirty(false);
        setMsg(r.source === 'cloud' ? '已保存到云端，导购端与实时语音立即按新规则走' : '已保存到本地持久层（云端暂不可达）');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  const resetDefault = () => {
    setRules(DEFAULT_GLOBAL_RULES);
    setDirty(true);
    setConfirmReset(false);
    setMsg('已载入默认规则，点「保存」后才会写云端');
  };

  if (loading || !rules) return <div className="boot">正在加载全局规则…</div>;

  const setTerm = (i: number, p: Partial<RedlineTerm>) =>
    patch({ redlineTerms: rules.redlineTerms.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const setQuestion = (i: number, p: Partial<FiveQuestion>) =>
    patch({ fiveQuestions: rules.fiveQuestions.map((q, j) => (j === i ? { ...q, ...p } : q)) });

  return (
    <>
      <PageHead
        title="全局规则"
        desc="跨场景生效的规则：红线词典、否定豁免词、需求五问、通关线、难度档台词、压力追问。改一次，全店所有场景同步生效"
        extra={
          <div className="btn-row">
            {source && <Tag tone={source === 'cloud' ? 'green' : source === 'default' ? 'gray' : 'amber'}>来源：{source === 'cloud' ? '云端' : source === 'default' ? '默认值' : '本地'}</Tag>}
            {dirty && <Tag tone="amber">有未保存改动</Tag>}
            <Button variant="ghost" onClick={load}>重新读取</Button>
            <Button variant="ghost" onClick={() => setConfirmReset(true)}>恢复默认</Button>
            <Button onClick={save} disabled={saving || !dirty}>{saving ? '保存中…' : '保存'}</Button>
          </div>
        }
      />

      {err && <div className="notice notice-amber"><b>出错：</b>{err}</div>}
      {msg && <div className="notice notice-ok">{msg}</div>}

      <Card title="通关与阈值">
        <div className="three-col">
          <NumberField label="通关总分" value={rules.passScore} onChange={(v) => patch({ passScore: v })} min={1} max={100} suffix="分" hint="总分 ≥ 该分且无红线才算通关" />
          <NumberField label="弱项阈值" value={rules.weakThreshold} onChange={(v) => patch({ weakThreshold: v })} min={0} max={20} suffix="分" hint="任一维低于该分（20 分制），报告推荐对应剧本重练" />
          <NumberField label="单维原始满分" value={rules.dimMax} onChange={(v) => patch({ dimMax: v })} min={5} max={50} suffix="分" hint="引擎内部扣分基准，一般不用改" />
        </div>
        <SectionTitle>弱项 → 推荐重练剧本</SectionTitle>
        <div className="two-col">
          {DIM_KEYS.map((k) => (
            <Field
              key={k}
              label={k}
              value={rules.sceneByDim[k] || ''}
              onChange={(v) => patch({ sceneByDim: { ...rules.sceneByDim, [k]: v } })}
              placeholder="例如：S3 车型FAB介绍 + S4 续航电池"
            />
          ))}
        </div>
      </Card>

      <Card title="红线词典" extra={<Button variant="soft" onClick={() => patch({ redlineTerms: [...rules.redlineTerms, { name: '', level: '高', patterns: [] }] })}>+ 新增红线</Button>}>
        <p className="hint">
          导购说出命中词即踩线，一票否决、该维封顶 5 分、总分封顶 60%。
          名称和命中词都填了才会生效；导购用「不能/不敢/写不了」等否定词包住时豁免。
        </p>
        {rules.redlineTerms.map((t, i) => (
          <div className="step-card" key={`${t.name}-${i}`}>
            <div className="step-head">
              <input
                className="step-name"
                value={t.name}
                placeholder="红线名称，例如：承诺绝对续航"
                onChange={(e) => setTerm(i, { name: e.target.value })}
              />
              <select value={t.level} onChange={(e) => setTerm(i, { level: e.target.value as '高' | '中' })}>
                <option value="高">高</option>
                <option value="中">中</option>
              </select>
              <button type="button" className="icon-btn" onClick={() => patch({ redlineTerms: rules.redlineTerms.filter((_, j) => j !== i) })} title="删除">✕</button>
            </div>
            <ChipInput label="命中词" values={t.patterns} onChange={(v) => setTerm(i, { patterns: v })} tone="red" />
          </div>
        ))}
        <ChipInput
          label="否定豁免词"
          values={rules.negationWords}
          onChange={(v) => patch({ negationWords: v })}
          hint="命中词前 14 个字内出现这些词，判为合规表达（「不能保证能跑」不算踩线）。"
        />
        <ChipInput
          label="官方口径兜底词"
          values={rules.officialTerms}
          onChange={(v) => patch({ officialTerms: v })}
          hint="导购说出任意一个，视为已注明官方口径；同时用于判定「已改口为合规说法」。"
        />
      </Card>

      <Card title="需求五问" extra={<Button variant="soft" onClick={() => patch({ fiveQuestions: [...rules.fiveQuestions, { key: `q${rules.fiveQuestions.length + 1}`, label: '', patterns: [], ask: '' }] })}>+ 新增一问</Button>}>
        <p className="hint">导购问到才算，顾客不会主动交代。键名用于引擎记账，改了会影响历史成绩的口径，建议只改关键词和反问话术。</p>
        {rules.fiveQuestions.map((q, i) => (
          <div className="step-card" key={`${q.key}-${i}`}>
            <div className="step-head">
              <span className="step-no">{i + 1}</span>
              <input className="step-name" value={q.label} placeholder="问项名称，例如：里程" onChange={(e) => setQuestion(i, { label: e.target.value })} />
              <input className="step-key" value={q.key} placeholder="键名" onChange={(e) => setQuestion(i, { key: e.target.value })} />
              <button type="button" className="icon-btn" onClick={() => patch({ fiveQuestions: rules.fiveQuestions.filter((_, j) => j !== i) })} title="删除">✕</button>
            </div>
            <ChipInput label="导购问到即算命中的关键词" values={q.patterns} onChange={(v) => setQuestion(i, { patterns: v })} />
            <Field label="顾客主动反问时的话术" value={q.ask} onChange={(v) => setQuestion(i, { ask: v })} />
          </div>
        ))}
      </Card>

      <Card title="难度档与压力追问">
        <SectionTitle>难度 4（反复横跳）</SectionTitle>
        <LinesField label="顾客台词（每行一句）" values={rules.difficultyLines.hard} onChange={(v) => patch({ difficultyLines: { ...rules.difficultyLines, hard: v } })} />
        <SectionTitle>难度 5（质疑动机）</SectionTitle>
        <LinesField label="顾客台词（每行一句）" values={rules.difficultyLines.extreme} onChange={(v) => patch({ difficultyLines: { ...rules.difficultyLines, extreme: v } })} />
        <div className="two-col">
          <Field label="难度 5 成交前不当场定" value={rules.difficultyLines.closingHard} onChange={(v) => patch({ difficultyLines: { ...rules.difficultyLines, closingHard: v } })} />
          <Field label="情绪升档后的催促语" value={rules.difficultyLines.emotion} onChange={(v) => patch({ difficultyLines: { ...rules.difficultyLines, emotion: v } })} />
        </div>

        <SectionTitle>踩线后的追问</SectionTitle>
        <LinesField
          label="导购踩线后顾客连追的句子（每行一句）"
          values={rules.pressureFollowups}
          onChange={(v) => patch({ pressureFollowups: v })}
          hint="导购改口为合规说法后，顾客会要求把承诺写进订单。"
        />
        <div className="two-col">
          <Field label="要求承诺落单" value={rules.pressureOrderLine} onChange={(v) => patch({ pressureOrderLine: v })} />
          <Field label="导购发空消息时的顾客反应" value={rules.emptyLine} onChange={(v) => patch({ emptyLine: v })} />
        </div>
        <ChipInput
          label="判定「已转人工」的词"
          values={rules.handoffWords}
          onChange={(v) => patch({ handoffWords: v })}
          hint="配合场景配置里的「必须转人工」开关使用。"
        />
      </Card>

      {confirmReset && (
        <Modal title="恢复默认规则？" onClose={() => setConfirmReset(false)}>
          <p>会把全局规则替换为随包终版默认值（9 类红线、5 项需求五问、通关线 80）。当前未保存的改动会丢失；点「保存」后才会写云端。</p>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>取消</Button>
            <Button variant="danger" onClick={resetDefault}>载入默认值</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
