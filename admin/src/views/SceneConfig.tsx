'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { useApp } from '../store';
import { Card, PageHead, Tag, Button, Field, Modal } from '../components/ui';
import { ChipInput, LinesField, NumberField, Switch, MultiPick, SectionTitle } from '../components/config-ui';
import { DEFAULT_SCENES } from '../config/defaults';
import { DIM_KEYS } from '../types/config';
import type { SceneConfig, SceneStep } from '../types/config';

const newStep = (n: number): SceneStep => ({
  id: `step-${Date.now().toString(36)}-${n}`,
  name: '',
  customerLine: '',
  keywords: [],
  required: true,
  hint: '',
});

export default function SceneConfigView() {
  const { tables } = useApp();
  const [scenes, setScenes] = useState<SceneConfig[]>([]);
  const [activeId, setActiveId] = useState('');
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = () => {
    setLoading(true);
    api.getScenes()
      .then((r) => {
        setScenes(r.scenes);
        setSource(r.source);
        setActiveId((prev) => prev && r.scenes.some((s) => s.id === prev) ? prev : (r.scenes[0]?.id || ''));
        setDirty(false);
        setErr('');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const active = useMemo(() => scenes.find((s) => s.id === activeId), [scenes, activeId]);

  const patch = (p: Partial<SceneConfig>) => {
    setScenes((list) => list.map((s) => (s.id === activeId ? { ...s, ...p } : s)));
    setDirty(true);
    setMsg('');
  };
  const patchStep = (idx: number, p: Partial<SceneStep>) => {
    if (!active) return;
    const steps = active.steps.map((s, i) => (i === idx ? { ...s, ...p } : s));
    patch({ steps });
  };
  const moveStep = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const to = idx + dir;
    if (to < 0 || to >= active.steps.length) return;
    const steps = [...active.steps];
    const [item] = steps.splice(idx, 1);
    steps.splice(to, 0, item);
    patch({ steps });
  };

  const save = () => {
    setSaving(true);
    setErr('');
    api.putScenes(scenes)
      .then((r) => {
        setScenes(r.scenes);
        setSource(r.source);
        setDirty(false);
        setMsg(r.source === 'cloud' ? '已保存到云端，导购端下次进入自动生效' : '已保存到本地持久层（云端暂不可达）');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  const resetDefault = () => {
    setScenes(DEFAULT_SCENES);
    setActiveId(DEFAULT_SCENES[0].id);
    setDirty(true);
    setConfirmReset(false);
    setMsg('已载入默认配置，点「保存」后才会写云端');
  };

  const addScene = () => {
    const maxNo = scenes.reduce((m, s) => {
      const n = Number(String(s.id).replace(/\D/g, ''));
      return Number.isFinite(n) ? Math.max(m, n) : m;
    }, 8);
    const id = `S${maxNo + 1}`;
    const tpl: SceneConfig = {
      ...DEFAULT_SCENES[0],
      id,
      name: '新场景',
      goal: '',
      order: scenes.length + 1,
      openings: { easy: '随便看看。', normal: '随便看看。', hard: '我赶时间，你别跟我绕。随便看看。' },
      steps: [newStep(1)],
      objections: [],
      pressureIds: [],
      qaIds: [],
      redlineTerms: [],
      goodAction: '',
      scorePoints: '',
    };
    setScenes((list) => [...list, tpl]);
    setActiveId(id);
    setDirty(true);
  };

  const removeScene = () => {
    if (!active) return;
    const next = scenes.filter((s) => s.id !== active.id);
    setScenes(next);
    setActiveId(next[0]?.id || '');
    setDirty(true);
    setConfirmDelete(false);
  };

  const personaOptions = useMemo(
    () => (tables.personas || []).map((p) => ({ id: String(p.id), text: `${p.name}｜${p.identity || ''}`.slice(0, 40) })),
    [tables.personas],
  );
  const pressureOptions = useMemo(
    () => (tables.pressures || []).map((p) => ({ id: String(p.id), text: String(p.line || '').slice(0, 46) })),
    [tables.pressures],
  );
  const qaOptions = useMemo(
    () => (tables.qa || []).map((q) => ({ id: String(q.id), text: String(q.question || '').slice(0, 46) })),
    [tables.qa],
  );

  const weightSum = active ? DIM_KEYS.reduce((a, k) => a + (Number(active.weights[k]) || 0), 0) : 0;

  if (loading) return <div className="boot">正在加载场景配置…</div>;

  return (
    <>
      <PageHead
        title="场景配置"
        desc="配置每个陪练场景的开场白、必经环节、异议池、绑定内容与评分口径；保存即写云端，导购端与实时语音立即按新配置走"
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

      <div className="cfg-layout">
        <div className="cfg-list">
          {scenes.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`cfg-item ${s.id === activeId ? 'active' : ''} ${s.enabled ? '' : 'off'}`}
              onClick={() => setActiveId(s.id)}
            >
              <div className="cfg-item-top">
                <b>{s.id}</b>
                <span>{s.name}</span>
                {!s.enabled && <Tag tone="gray">停用</Tag>}
              </div>
              <div className="cfg-item-sub">
                环节 {s.steps.length} · 异议 {s.objections.length} · 轮数 {s.maxTurns}
                {s.requireHandoff ? ' · 必须转人工' : ''}
              </div>
            </button>
          ))}
          <Button variant="soft" onClick={addScene} className="cfg-add">+ 新增场景</Button>
        </div>

        <div className="cfg-main">
          {!active ? (
            <Card title="未选择场景"><p className="muted">左侧选择一个场景开始配置。</p></Card>
          ) : (
            <>
              <Card title={`${active.id} ${active.name}`} extra={<Button variant="danger" onClick={() => setConfirmDelete(true)}>删除场景</Button>}>
                <div className="two-col">
                  <Field label="场景名称" value={active.name} onChange={(v) => patch({ name: v })} />
                  <Field label="场景目标" value={active.goal} onChange={(v) => patch({ goal: v })} placeholder="例如：五问里拿齐四问，建议6-8轮" />
                </div>
                <div className="three-col">
                  <NumberField label="排序" value={active.order} onChange={(v) => patch({ order: v })} min={1} max={999} />
                  <NumberField label="最低难度" value={active.difficultyMin} onChange={(v) => patch({ difficultyMin: v })} min={1} max={5} />
                  <NumberField label="最高难度" value={active.difficultyMax} onChange={(v) => patch({ difficultyMax: v })} min={1} max={5} />
                </div>
                <Switch label="启用该场景" checked={active.enabled} onChange={(v) => patch({ enabled: v })} hint="停用后导购端大厅不再显示，训练中已开始的会话不受影响。" />
                <MultiPick
                  label="适用人设"
                  options={personaOptions}
                  values={active.personaIds}
                  onChange={(v) => patch({ personaIds: v })}
                  hint="一个都不选 = 不限人设。"
                />
              </Card>

              <Card title="开场白（按难度分档）">
                <Field label="简单（难度 1-2）" value={active.openings.easy} onChange={(v) => patch({ openings: { ...active.openings, easy: v } })} multiline />
                <Field label="标准（难度 3-4）" value={active.openings.normal} onChange={(v) => patch({ openings: { ...active.openings, normal: v } })} multiline />
                <Field label="刁钻（难度 5）" value={active.openings.hard} onChange={(v) => patch({ openings: { ...active.openings, hard: v } })} multiline hint="难度 5 的顾客一上来就催，台词要带压迫感。" />
              </Card>

              <Card title="必经环节（可判定）" extra={<Button variant="soft" onClick={() => patch({ steps: [...active.steps, newStep(active.steps.length + 1)] })}>+ 新增环节</Button>}>
                <p className="hint">
                  导购说出「判定关键词」里的任意一个，该环节即算完成；顾客会按顺序把话题推进到下一个还没走到的环节。
                  必须环节没走到，报告里逐条点名并从「需求挖掘」扣分。
                </p>
                {active.steps.length === 0 && <p className="muted">还没有环节，点右上角新增。</p>}
                {active.steps.map((st, i) => (
                  <div className="step-card" key={st.id}>
                    <div className="step-head">
                      <span className="step-no">{i + 1}</span>
                      <input
                        className="step-name"
                        value={st.name}
                        placeholder="环节名称，例如：问每天里程"
                        onChange={(e) => patchStep(i, { name: e.target.value })}
                      />
                      <label className="step-req">
                        <input type="checkbox" checked={st.required} onChange={(e) => patchStep(i, { required: e.target.checked })} />
                        必须
                      </label>
                      <button type="button" className="icon-btn" onClick={() => moveStep(i, -1)} disabled={i === 0} title="上移">↑</button>
                      <button type="button" className="icon-btn" onClick={() => moveStep(i, 1)} disabled={i === active.steps.length - 1} title="下移">↓</button>
                      <button type="button" className="icon-btn" onClick={() => patch({ steps: active.steps.filter((_, j) => j !== i) })} title="删除">✕</button>
                    </div>
                    <Field label="顾客推进到该环节时说的话" value={st.customerLine} onChange={(v) => patchStep(i, { customerLine: v })} />
                    <ChipInput
                      label="判定关键词（导购说到任意一个即完成）"
                      values={st.keywords}
                      onChange={(v) => patchStep(i, { keywords: v })}
                      placeholder="输入关键词后回车"
                    />
                    <Field label="没走到时的改进提示" value={st.hint} onChange={(v) => patchStep(i, { hint: v })} />
                  </div>
                ))}
              </Card>

              <Card title="异议池与绑定内容">
                <LinesField
                  label="场景专属异议（每行一条）"
                  values={active.objections}
                  onChange={(v) => patch({ objections: v })}
                  hint="顾客没话可说时从这里抛；和顾客人设自带的典型异议、绑定的压力测试一起轮换。"
                />
                <MultiPick
                  label="绑定压力测试"
                  options={pressureOptions}
                  values={active.pressureIds}
                  onChange={(v) => patch({ pressureIds: v })}
                  hint="一个都不选 = 全部 10 句都可能出现。"
                />
                <MultiPick
                  label="绑定知识问答"
                  options={qaOptions}
                  values={active.qaIds}
                  onChange={(v) => patch({ qaIds: v })}
                  hint="一个都不选 = 全部 QA 都可能问到。"
                />
              </Card>

              <Card title="评分口径">
                <SectionTitle extra={<Tag tone={weightSum === 100 ? 'green' : 'amber'}>权重合计 {weightSum}</Tag>}>五维权重</SectionTitle>
                <div className="weights-grid">
                  {DIM_KEYS.map((k) => (
                    <NumberField
                      key={k}
                      label={k}
                      value={Number(active.weights[k]) || 0}
                      onChange={(v) => patch({ weights: { ...active.weights, [k]: v } })}
                      min={0}
                      max={60}
                      suffix="分"
                    />
                  ))}
                </div>
                <p className="hint">引擎内部按 20 分制扣分，再按这里的权重换算；默认各 20 分、合计 100 分。</p>

                <SectionTitle>红线与流程</SectionTitle>
                <Switch
                  label="该场景必须转人工"
                  checked={active.requireHandoff}
                  onChange={(v) => patch({ requireHandoff: v })}
                  hint="开启后，导购全程没说「转店长/售后专员/转人工」等词，判一条「该转人工不转」红线，一票否决。"
                />
                <div className="three-col">
                  <NumberField label="建议轮数上限" value={active.maxTurns} onChange={(v) => patch({ maxTurns: v })} min={3} max={60} suffix="轮" />
                  <NumberField label="建议时长上限" value={active.maxMinutes} onChange={(v) => patch({ maxMinutes: v })} min={1} max={120} suffix="分钟" />
                </div>

                <SectionTitle extra={<Button variant="soft" onClick={() => patch({ redlineTerms: [...active.redlineTerms, { name: '', level: '高', patterns: [] }] })}>+ 新增红线</Button>}>场景专属红线</SectionTitle>
                <p className="hint">叠加在全局红线词典之上，只对这一个场景生效。</p>
                {active.redlineTerms.map((t, i) => (
                  <div className="step-card" key={`${t.name}-${i}`}>
                    <div className="step-head">
                      <input
                        className="step-name"
                        value={t.name}
                        placeholder="红线名称，例如：承诺当场提车"
                        onChange={(e) => {
                          const next = active.redlineTerms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x));
                          patch({ redlineTerms: next });
                        }}
                      />
                      <select
                        value={t.level}
                        onChange={(e) => {
                          const next = active.redlineTerms.map((x, j) => (j === i ? { ...x, level: e.target.value as '高' | '中' } : x));
                          patch({ redlineTerms: next });
                        }}
                      >
                        <option value="高">高</option>
                        <option value="中">中</option>
                      </select>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => patch({ redlineTerms: active.redlineTerms.filter((_, j) => j !== i) })}
                        title="删除"
                      >✕</button>
                    </div>
                    <ChipInput
                      label="命中词"
                      values={t.patterns}
                      onChange={(v) => {
                        const next = active.redlineTerms.map((x, j) => (j === i ? { ...x, patterns: v } : x));
                        patch({ redlineTerms: next });
                      }}
                      tone="red"
                    />
                  </div>
                ))}

                <SectionTitle>展示文案</SectionTitle>
                <Field label="合格导购动作" value={active.goodAction} onChange={(v) => patch({ goodAction: v })} multiline />
                <Field label="评分要点" value={active.scorePoints} onChange={(v) => patch({ scorePoints: v })} multiline />
              </Card>
            </>
          )}
        </div>
      </div>

      {confirmReset && (
        <Modal title="恢复默认配置？" onClose={() => setConfirmReset(false)}>
          <p>会把全部场景配置替换为随包终版默认值（8 个场景、默认环节与权重）。当前未保存的改动会丢失；点「保存」后才会写云端。</p>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>取消</Button>
            <Button variant="danger" onClick={resetDefault}>载入默认值</Button>
          </div>
        </Modal>
      )}

      {confirmDelete && active && (
        <Modal title={`删除场景 ${active.id} ${active.name}？`} onClose={() => setConfirmDelete(false)}>
          <p>删除后导购端大厅不再出现该场景。已有训练成绩不受影响。建议优先用「停用」而不是删除。</p>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>取消</Button>
            <Button variant="danger" onClick={removeScene}>确认删除</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
