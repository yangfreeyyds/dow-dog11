'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { Card, PageHead, Tag, Button, Field, Modal } from '../components/ui';
import { LinesField, NumberField, Switch, MultiPick, SectionTitle, SelectField } from '../components/config-ui';
import { DEFAULT_COURSES } from '../config/learn-defaults';
import type { Course, Chapter, Question, ExamPaper } from '../types/learn';
import type { SceneConfig } from '../types/config';

const newChapter = (n: number): Chapter => ({
  id: `CH-${Date.now().toString(36).toUpperCase()}-${n}`,
  title: '',
  content: '',
  keyPoints: [],
  questionIds: [],
  sceneIds: [],
  pending: false,
});

/**
 * 课程与章节配置（教学层）
 * 课程决定「学什么」，并绑定结课试卷与通关后的陪练场景，
 * 三者由此串成 学 → 考 → 练 的固定路径。
 */
export default function CourseConfigView() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [papers, setPapers] = useState<ExamPaper[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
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
    Promise.all([api.getCourses(), api.getPapers(), api.getQuestions(), api.getScenes()])
      .then(([c, p, q, s]) => {
        setCourses(c.courses);
        setPapers(p.papers);
        setQuestions(q.questions);
        setScenes(s.scenes);
        setSource(c.source);
        setActiveId((prev) => (prev && c.courses.some((x) => x.id === prev) ? prev : (c.courses[0]?.id || '')));
        setDirty(false);
        setErr('');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const active = useMemo(() => courses.find((c) => c.id === activeId), [courses, activeId]);

  const patch = (p: Partial<Course>) => {
    setCourses((list) => list.map((c) => (c.id === activeId ? { ...c, ...p } : c)));
    setDirty(true);
    setMsg('');
  };
  const patchChapter = (idx: number, p: Partial<Chapter>) => {
    if (!active) return;
    patch({ chapters: active.chapters.map((ch, i) => (i === idx ? { ...ch, ...p } : ch)) });
  };
  const moveChapter = (idx: number, dir: -1 | 1) => {
    if (!active) return;
    const to = idx + dir;
    if (to < 0 || to >= active.chapters.length) return;
    const next = [...active.chapters];
    const [item] = next.splice(idx, 1);
    next.splice(to, 0, item);
    patch({ chapters: next });
  };
  const addChapter = () => {
    if (!active) return;
    patch({ chapters: [...active.chapters, newChapter(active.chapters.length + 1)] });
  };
  const removeChapter = (idx: number) => {
    if (!active) return;
    patch({ chapters: active.chapters.filter((_, i) => i !== idx) });
  };

  const save = () => {
    setSaving(true);
    setErr('');
    api.putCourses(courses)
      .then((r) => {
        setCourses(r.courses);
        setSource(r.source);
        setDirty(false);
        setMsg(r.source === 'cloud' ? '已保存到云端，导购端下次进入自动生效' : '已保存到本地持久层（云端暂不可达）');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  const resetDefault = () => {
    setCourses(DEFAULT_COURSES);
    setActiveId(DEFAULT_COURSES[0].id);
    setDirty(true);
    setConfirmReset(false);
  };

  const addCourse = () => {
    const id = `C${courses.length + 1}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
    const tpl: Course = {
      id,
      name: '新课程',
      enabled: true,
      order: courses.length + 1,
      goal: '',
      chapters: [newChapter(1)],
      paperId: '',
      sceneIds: [],
      requireStudyBeforeExam: true,
    };
    setCourses((list) => [...list, tpl]);
    setActiveId(id);
    setDirty(true);
  };

  const removeCourse = () => {
    if (!active) return;
    const next = courses.filter((c) => c.id !== active.id);
    setCourses(next);
    setActiveId(next[0]?.id || '');
    setDirty(true);
    setConfirmDelete(false);
  };

  const sceneOptions = useMemo(
    () => scenes.map((s) => ({ id: s.id, text: `${s.name}｜${s.goal}`.slice(0, 40) })),
    [scenes],
  );
  const paperOptions = useMemo(
    () => papers.map((p) => ({ id: p.id, text: `${p.name}（及格 ${p.passScore} 分）` })),
    [papers],
  );
  const questionOptions = useMemo(
    () => questions.map((q) => ({
      id: q.id,
      text: `${q.pending ? '【待补充】' : ''}${q.content}`.slice(0, 46),
    })),
    [questions],
  );

  if (loading) return <div className="boot">正在加载课程配置…</div>;

  return (
    <>
      <PageHead
        title="课程与章节"
        desc="配置导购要学什么：每门课由若干章节组成，章节绑定自测题与推荐陪练场景；课程绑定结课试卷，由此形成 学 → 考 → 练 的固定路径"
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
          {courses.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`cfg-item ${c.id === activeId ? 'active' : ''} ${c.enabled ? '' : 'off'}`}
              onClick={() => setActiveId(c.id)}
            >
              <div className="cfg-item-top">
                <b>{c.id}</b>
                <span>{c.name}</span>
                {!c.enabled && <Tag tone="gray">停用</Tag>}
              </div>
              <div className="cfg-item-sub">
                章节 {c.chapters.length} · 试卷 {c.paperId || '未绑定'} · 场景 {c.sceneIds.length}
              </div>
            </button>
          ))}
          <Button variant="soft" onClick={addCourse} className="cfg-add">+ 新增课程</Button>
        </div>

        <div className="cfg-main">
          {!active ? (
            <Card title="未选择课程"><p className="muted">左侧选择一门课程开始配置。</p></Card>
          ) : (
            <>
              <Card title={`${active.id} ${active.name}`} extra={<Button variant="danger" onClick={() => setConfirmDelete(true)}>删除课程</Button>}>
                <div className="two-col">
                  <Field label="课程名称" value={active.name} onChange={(v) => patch({ name: v })} />
                  <Field label="课程目标" value={active.goal} onChange={(v) => patch({ goal: v })} placeholder="例如：把九条红线练成肌肉记忆" />
                </div>
                <div className="three-col">
                  <NumberField label="排序" value={active.order} onChange={(v) => patch({ order: v })} min={1} max={999} />
                  <SelectField
                    label="结课试卷"
                    value={active.paperId}
                    options={paperOptions}
                    onChange={(v) => patch({ paperId: v })}
                    placeholder="（不考试）"
                    hint="导购学完章节后参加这张试卷。"
                  />
                  <div className="field">
                    <Switch
                      label="学完才能考试"
                      checked={active.requireStudyBeforeExam}
                      onChange={(v) => patch({ requireStudyBeforeExam: v })}
                      hint="开启后，未学完全部章节无法开始考试。"
                    />
                  </div>
                </div>
                <Switch label="启用该课程" checked={active.enabled} onChange={(v) => patch({ enabled: v })} hint="停用后导购端不再显示，已有的学习进度与成绩保留。" />
                <MultiPick
                  label="通关后推荐去练的陪练场景"
                  options={sceneOptions}
                  values={active.sceneIds}
                  onChange={(v) => patch({ sceneIds: v })}
                  hint="考试通关且没有薄弱维度时，推荐这些场景做进阶练习。"
                />
              </Card>

              <Card
                title={`章节（${active.chapters.length}）`}
                extra={<Button variant="soft" onClick={addChapter}>+ 新增章节</Button>}
              >
                {active.chapters.length === 0 && <p className="muted">还没有章节，点右上角新增。</p>}
                {active.chapters.map((ch, idx) => (
                  <div key={ch.id} className="step-card">
                    <div className="step-head">
                      <b>第 {idx + 1} 章</b>
                      <span className="muted">{ch.id}</span>
                      {ch.pending && <Tag tone="amber">含待补充内容</Tag>}
                      <span className="step-actions">
                        <Button variant="ghost" onClick={() => moveChapter(idx, -1)} disabled={idx === 0}>上移</Button>
                        <Button variant="ghost" onClick={() => moveChapter(idx, 1)} disabled={idx === active.chapters.length - 1}>下移</Button>
                        <Button variant="danger" onClick={() => removeChapter(idx)}>删除</Button>
                      </span>
                    </div>
                    <Field label="章节标题" value={ch.title} onChange={(v) => patchChapter(idx, { title: v })} />
                    <Field
                      label="学习正文"
                      value={ch.content}
                      onChange={(v) => patchChapter(idx, { content: v })}
                      multiline
                      placeholder="导购在手机上读到的内容；建议分点写，短句为主"
                    />
                    <LinesField
                      label="要点（每行一条）"
                      values={ch.keyPoints}
                      onChange={(v) => patchChapter(idx, { keyPoints: v })}
                      hint="显示在章节末尾，帮助导购快速回顾。"
                    />
                    <MultiPick
                      label="本章自测题"
                      options={questionOptions}
                      values={ch.questionIds}
                      onChange={(v) => patchChapter(idx, { questionIds: v })}
                      hint="学完本章可以自测的题目；在「题库与试卷」页维护。"
                    />
                    <MultiPick
                      label="学完本章推荐去练的场景"
                      options={sceneOptions}
                      values={ch.sceneIds}
                      onChange={(v) => patchChapter(idx, { sceneIds: v })}
                    />
                    <Switch
                      label="正文含待门店补充内容"
                      checked={ch.pending}
                      onChange={(v) => patchChapter(idx, { pending: v })}
                      hint="标记后导购端会提示「本节含待补充资料」，避免导购当成定论。"
                    />
                  </div>
                ))}
              </Card>

              <Card title="学习路径说明">
                <SectionTitle>闭环规则</SectionTitle>
                <ul className="hint-list">
                  <li>导购按课程顺序学章节；每章学完即写云端，全店可见。</li>
                  <li>开启「学完才能考试」后，未学完的章节会在开始考试时被拦下并列出。</li>
                  <li>考试交卷后按能力维度聚合得分，低于 60% 的维度判为薄弱项。</li>
                  <li>薄弱维度通过全局规则的「弱项维度 → 推荐剧本」映射到陪练场景，导购点一下就能去练。</li>
                  <li>全部达标时，改推课程绑定的进阶场景。</li>
                </ul>
              </Card>
            </>
          )}
        </div>
      </div>

      {confirmReset && (
        <Modal title="恢复默认课程" onClose={() => setConfirmReset(false)}>
          <p>会把课程与章节替换为内置的 4 门课（合规底线 / 需求挖掘 / 产品知识与口径 / 异议处理与成交）。需要再点「保存」才会写云端。</p>
          <div className="btn-row">
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>取消</Button>
            <Button onClick={resetDefault}>确认恢复</Button>
          </div>
        </Modal>
      )}

      {confirmDelete && active && (
        <Modal title={`删除课程 ${active.id}`} onClose={() => setConfirmDelete(false)}>
          <p>删除后导购端不再显示该课程。已有的学习进度与考试成绩不会被删除。</p>
          <div className="btn-row">
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>取消</Button>
            <Button variant="danger" onClick={removeCourse}>确认删除</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
