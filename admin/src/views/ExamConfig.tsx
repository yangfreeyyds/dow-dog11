'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { Card, PageHead, Tag, Button, Field, Empty } from '../components/ui';
import { ChipInput, NumberField, Switch, MultiPick, SelectField } from '../components/config-ui';
import { DEFAULT_QUESTIONS, DEFAULT_PAPERS } from '../config/learn-defaults';
import { DIM_KEYS, type DimKey } from '../types/config';
import type {
  Question, ExamPaper, Course, ExamAttempt, ChoiceOption, BlankItem,
} from '../types/learn';

const TYPE_LABEL: Record<Question['type'], string> = {
  choice: '选择题', judge: '判断题', blank: '填空题', text: '简答题',
};

const newQuestion = (n: number): Question => ({
  id: `Q${Date.now().toString(36).toUpperCase().slice(-4)}${n}`,
  type: 'choice',
  content: '',
  dim: '产品知识',
  tags: [],
  pending: false,
  enabled: true,
  multiple: false,
  options: [
    { id: 'A', content: '', correct: true },
    { id: 'B', content: '', correct: false },
  ],
});

const newPaper = (n: number): ExamPaper => ({
  id: `P${Date.now().toString(36).toUpperCase().slice(-4)}${n}`,
  name: '新试卷',
  enabled: true,
  courseId: '',
  desc: '',
  strategy: { type: 'fixed', questionIds: [] },
  durationMinutes: 15,
  passScore: 80,
  weights: {},
  maxAttempts: 0,
  sceneByDim: {},
});

type Tab = 'questions' | 'papers' | 'attempts';

/**
 * 题库 · 试卷 · 考试记录
 *
 * 题目模型沿用开源项目 quizzy（MIT）的单选 / 多选 / 填空（正则）/ 简答四型与试卷权重设计，
 * 额外给每题挂「能力维度」，交卷后按维度聚合，薄弱维度直接驱动陪练场景推荐。
 */
export default function ExamConfigView() {
  const [tab, setTab] = useState<Tab>('questions');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [papers, setPapers] = useState<ExamPaper[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [activeQ, setActiveQ] = useState('');
  const [activeP, setActiveP] = useState('');
  const [dimFilter, setDimFilter] = useState<string>('');
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirtyQ, setDirtyQ] = useState(false);
  const [dirtyP, setDirtyP] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([api.getQuestions(), api.getPapers(), api.getCourses(), api.listExamAttempts()])
      .then(([q, p, c, a]) => {
        setQuestions(q.questions);
        setPapers(p.papers);
        setCourses(c.courses);
        setAttempts(a.rows);
        setSource(q.source);
        setActiveQ((prev) => (prev && q.questions.some((x) => x.id === prev) ? prev : (q.questions[0]?.id || '')));
        setActiveP((prev) => (prev && p.papers.some((x) => x.id === prev) ? prev : (p.papers[0]?.id || '')));
        setDirtyQ(false);
        setDirtyP(false);
        setErr('');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const q = useMemo(() => questions.find((x) => x.id === activeQ), [questions, activeQ]);
  const p = useMemo(() => papers.find((x) => x.id === activeP), [papers, activeP]);

  const filteredQuestions = useMemo(
    () => (dimFilter ? questions.filter((x) => x.dim === dimFilter) : questions),
    [questions, dimFilter],
  );

  const chapterOptions = useMemo(() => courses.flatMap((c) => c.chapters.map((ch) => ({
    id: ch.id, text: `${c.name} · ${ch.title}`.slice(0, 40),
  }))), [courses]);

  const courseOptions = useMemo(
    () => courses.map((c) => ({ id: c.id, text: c.name })),
    [courses],
  );

  const questionOptions = useMemo(
    () => questions.map((x) => ({
      id: x.id,
      text: `${x.pending ? '【待补充】' : ''}${TYPE_LABEL[x.type]}｜${x.content}`.slice(0, 46),
    })),
    [questions],
  );

  /* ---------------- 题库改动 ---------------- */
  const patchQ = (patch: Partial<Question>) => {
    setQuestions((list) => list.map((x) => (x.id === activeQ ? { ...x, ...patch } : x)));
    setDirtyQ(true);
    setMsg('');
  };
  const setType = (type: Question['type']) => {
    const patch: Partial<Question> = { type };
    if (type === 'choice') {
      patch.options = q?.options && q.options.length ? q.options : [
        { id: 'A', content: '', correct: true }, { id: 'B', content: '', correct: false },
      ];
      patch.multiple = false;
    } else if (type === 'judge') {
      patch.options = [
        { id: 'T', content: '正确', correct: true }, { id: 'F', content: '错误', correct: false },
      ];
      patch.multiple = false;
    } else if (type === 'blank') {
      patch.blanks = q?.blanks && q.blanks.length ? q.blanks : [{ key: 'b1', answer: '' }];
    } else {
      patch.answerText = q?.answerText || '';
      patch.keywords = q?.keywords || [];
    }
    patchQ(patch);
  };
  const patchOption = (idx: number, patch: Partial<ChoiceOption>) => {
    if (!q?.options) return;
    const options = q.options.map((o, i) => (i === idx ? { ...o, ...patch } : o));
    patchQ({ options });
  };
  const markCorrect = (idx: number) => {
    if (!q?.options) return;
    // 单选/判断：只能有一个正确；多选：切换
    const options = q.options.map((o, i) => (
      q.multiple ? (i === idx ? { ...o, correct: !o.correct } : o) : { ...o, correct: i === idx }
    ));
    patchQ({ options });
  };
  const addOption = () => {
    if (!q?.options) return;
    const id = String.fromCharCode(65 + q.options.length);
    patchQ({ options: [...q.options, { id, content: '', correct: false }] });
  };
  const removeOption = (idx: number) => {
    if (!q?.options) return;
    patchQ({ options: q.options.filter((_, i) => i !== idx) });
  };
  const patchBlank = (idx: number, patch: Partial<BlankItem>) => {
    if (!q?.blanks) return;
    patchQ({ blanks: q.blanks.map((b, i) => (i === idx ? { ...b, ...patch } : b)) });
  };
  const addBlank = () => {
    if (!q?.blanks) return;
    patchQ({ blanks: [...q.blanks, { key: `b${q.blanks.length + 1}`, answer: '' }] });
  };
  const removeBlank = (idx: number) => {
    if (!q?.blanks) return;
    patchQ({ blanks: q.blanks.filter((_, i) => i !== idx) });
  };
  const addQuestion = () => {
    const nq = newQuestion(questions.length + 1);
    setQuestions((list) => [...list, nq]);
    setActiveQ(nq.id);
    setDirtyQ(true);
  };
  const removeQuestion = () => {
    if (!q) return;
    const next = questions.filter((x) => x.id !== q.id);
    setQuestions(next);
    setActiveQ(next[0]?.id || '');
    setDirtyQ(true);
  };
  const saveQuestions = () => {
    setSaving(true);
    setErr('');
    api.putQuestions(questions)
      .then((r) => {
        setQuestions(r.questions);
        setSource(r.source);
        setDirtyQ(false);
        setMsg(r.source === 'cloud' ? '题库已保存到云端，新考试立即按新题库抽题' : '题库已保存到本地持久层（云端暂不可达）');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  /* ---------------- 试卷改动 ---------------- */
  const patchP = (patch: Partial<ExamPaper>) => {
    setPapers((list) => list.map((x) => (x.id === activeP ? { ...x, ...patch } : x)));
    setDirtyP(true);
    setMsg('');
  };
  const setStrategyType = (type: 'fixed' | 'random') => {
    if (type === 'fixed') patchP({ strategy: { type: 'fixed', questionIds: [] } });
    else patchP({ strategy: { type: 'random', count: 5, dims: [], tags: [], chapterIds: [] } });
  };
  const addPaper = () => {
    const np = newPaper(papers.length + 1);
    setPapers((list) => [...list, np]);
    setActiveP(np.id);
    setDirtyP(true);
  };
  const removePaper = () => {
    if (!p) return;
    const next = papers.filter((x) => x.id !== p.id);
    setPapers(next);
    setActiveP(next[0]?.id || '');
    setDirtyP(true);
  };
  const savePapers = () => {
    setSaving(true);
    setErr('');
    api.putPapers(papers)
      .then((r) => {
        setPapers(r.papers);
        setSource(r.source);
        setDirtyP(false);
        setMsg(r.source === 'cloud' ? '试卷已保存到云端，导购端立即生效' : '试卷已保存到本地持久层（云端暂不可达）');
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)))
      .finally(() => setSaving(false));
  };

  const resetDefaults = () => {
    setQuestions(DEFAULT_QUESTIONS);
    setPapers(DEFAULT_PAPERS);
    setActiveQ(DEFAULT_QUESTIONS[0].id);
    setActiveP(DEFAULT_PAPERS[0].id);
    setDirtyQ(true);
    setDirtyP(true);
    setMsg('已载入默认题库与试卷，点对应的「保存」才会写云端');
  };

  if (loading) return <div className="boot">正在加载题库与试卷…</div>;

  const dirty = tab === 'questions' ? dirtyQ : tab === 'papers' ? dirtyP : false;

  return (
    <>
      <PageHead
        title="题库与试卷"
        desc="维护考试题目与试卷：题型支持单选 / 多选 / 判断 / 填空（可正则）/ 简答；每题挂一个能力维度，交卷后按维度找薄弱项并推荐陪练场景"
        extra={
          <div className="btn-row">
            {source && <Tag tone={source === 'cloud' ? 'green' : source === 'default' ? 'gray' : 'amber'}>来源：{source === 'cloud' ? '云端' : source === 'default' ? '默认值' : '本地'}</Tag>}
            {dirty && <Tag tone="amber">有未保存改动</Tag>}
            <Button variant="ghost" onClick={load}>重新读取</Button>
            <Button variant="ghost" onClick={resetDefaults}>载入默认</Button>
            {tab === 'questions' && (
              <Button onClick={saveQuestions} disabled={saving || !dirtyQ}>{saving ? '保存中…' : '保存题库'}</Button>
            )}
            {tab === 'papers' && (
              <Button onClick={savePapers} disabled={saving || !dirtyP}>{saving ? '保存中…' : '保存试卷'}</Button>
            )}
          </div>
        }
      />

      {err && <div className="notice notice-amber"><b>出错：</b>{err}</div>}
      {msg && <div className="notice notice-ok">{msg}</div>}

      <div className="tab-row">
        <button type="button" className={`tab-btn ${tab === 'questions' ? 'active' : ''}`} onClick={() => setTab('questions')}>
          题库（{questions.length}）
        </button>
        <button type="button" className={`tab-btn ${tab === 'papers' ? 'active' : ''}`} onClick={() => setTab('papers')}>
          试卷（{papers.length}）
        </button>
        <button type="button" className={`tab-btn ${tab === 'attempts' ? 'active' : ''}`} onClick={() => setTab('attempts')}>
          考试记录（{attempts.length}）
        </button>
      </div>

      {/* ============================ 题库 ============================ */}
      {tab === 'questions' && (
        <div className="cfg-layout">
          <div className="cfg-list">
            <select
              className="dt-search"
              value={dimFilter}
              onChange={(e) => setDimFilter(e.target.value)}
              style={{ maxWidth: '100%', marginBottom: 4 }}
            >
              <option value="">全部维度（{questions.length}）</option>
              {DIM_KEYS.map((d) => (
                <option key={d} value={d}>{d}（{questions.filter((x) => x.dim === d).length}）</option>
              ))}
            </select>
            {filteredQuestions.map((x) => (
              <button
                key={x.id}
                type="button"
                className={`cfg-item ${x.id === activeQ ? 'active' : ''} ${x.enabled && !x.pending ? '' : 'off'}`}
                onClick={() => setActiveQ(x.id)}
              >
                <div className="cfg-item-top">
                  <b>{x.id}</b>
                  <span>{TYPE_LABEL[x.type]}</span>
                  {x.pending && <Tag tone="amber">待补充</Tag>}
                  {!x.enabled && <Tag tone="gray">停用</Tag>}
                </div>
                <div className="cfg-item-sub">{x.content.slice(0, 34)}</div>
                <div className="cfg-item-sub">{x.dim}</div>
              </button>
            ))}
            <Button variant="soft" onClick={addQuestion} className="cfg-add">+ 新增题目</Button>
          </div>

          <div className="cfg-main">
            {!q ? (
              <Card title="未选择题目"><p className="muted">左侧选择一道题开始编辑。</p></Card>
            ) : (
              <Card title={`${q.id} ${TYPE_LABEL[q.type]}`} extra={<Button variant="danger" onClick={removeQuestion}>删除题目</Button>}>
                <Field label="题干" value={q.content} onChange={(v) => patchQ({ content: v })} multiline />
                <div className="three-col">
                  <SelectField
                    label="题型"
                    value={q.type}
                    options={Object.entries(TYPE_LABEL).map(([id, text]) => ({ id, text }))}
                    onChange={(v) => setType(v as Question['type'])}
                  />
                  <SelectField
                    label="考察维度"
                    value={q.dim}
                    options={DIM_KEYS.map((d) => ({ id: d, text: d }))}
                    onChange={(v) => patchQ({ dim: v as DimKey })}
                    hint="交卷后按维度聚合，低于 60% 判为薄弱项。"
                  />
                  <SelectField
                    label="所属章节"
                    value={q.chapterId || ''}
                    options={chapterOptions}
                    onChange={(v) => patchQ({ chapterId: v || undefined })}
                    placeholder="（不绑定章节）"
                  />
                </div>
                <ChipInput label="标签" values={q.tags} onChange={(v) => patchQ({ tags: v })} placeholder="输入后回车添加" />

                {(q.type === 'choice' || q.type === 'judge') && (
                  <>
                    {q.type === 'choice' && (
                      <Switch label="多选题" checked={!!q.multiple} onChange={(v) => patchQ({ multiple: v })} hint="多选：全对满分，漏选且无错选得一半，有错选 0 分。" />
                    )}
                    <div className="field">
                      <span className="field-label">选项（勾选正确答案）</span>
                      {(q.options || []).map((o, i) => (
                        <div className="opt-row" key={`${o.id}-${i}`}>
                          <span className="opt-id">{o.id}</span>
                          <input
                            type="text"
                            value={o.content}
                            placeholder="选项内容"
                            onChange={(e) => patchOption(i, { content: e.target.value })}
                          />
                          <label>
                            <input type="checkbox" checked={o.correct} onChange={() => markCorrect(i)} />
                            正确
                          </label>
                          {q.type === 'choice' && (q.options || []).length > 2 && (
                            <Button variant="ghost" onClick={() => removeOption(i)}>删除</Button>
                          )}
                        </div>
                      ))}
                      {q.type === 'choice' && <Button variant="soft" onClick={addOption}>+ 新增选项</Button>}
                    </div>
                  </>
                )}

                {q.type === 'blank' && (
                  <div className="field">
                    <span className="field-label">填空（答案可填正则，如「载人|带人|后座」）</span>
                    {(q.blanks || []).map((b, i) => (
                      <div className="opt-row" key={`${b.key}-${i}`}>
                        <span className="opt-id">{b.key}</span>
                        <input
                          type="text"
                          value={b.answer}
                          placeholder="标准答案"
                          onChange={(e) => patchBlank(i, { answer: e.target.value })}
                        />
                        <label>
                          <input type="checkbox" checked={!!b.regex} onChange={(e) => patchBlank(i, { regex: e.target.checked })} />
                          正则
                        </label>
                        {(q.blanks || []).length > 1 && (
                          <Button variant="ghost" onClick={() => removeBlank(i)}>删除</Button>
                        )}
                      </div>
                    ))}
                    <Button variant="soft" onClick={addBlank}>+ 新增一个空</Button>
                  </div>
                )}

                {q.type === 'text' && (
                  <>
                    <Field
                      label="参考答案（展示用）"
                      value={q.answerText || ''}
                      onChange={(v) => patchQ({ answerText: v })}
                      multiline
                    />
                    <ChipInput
                      label="判分关键词"
                      values={q.keywords || []}
                      onChange={(v) => patchQ({ keywords: v })}
                      hint="按命中比例给分；一个都不填时，作答满 10 个字即给满分。"
                    />
                  </>
                )}

                <Field label="解析（答完展示）" value={q.solution || ''} onChange={(v) => patchQ({ solution: v })} multiline />
                <Switch
                  label="内容待门店补充"
                  checked={q.pending}
                  onChange={(v) => patchQ({ pending: v, enabled: v ? false : q.enabled })}
                  hint="标记后该题不会进入抽题池，直到门店补齐真实资料并取消标记。"
                />
                <Switch label="启用该题" checked={q.enabled} onChange={(v) => patchQ({ enabled: v })} />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ============================ 试卷 ============================ */}
      {tab === 'papers' && (
        <div className="cfg-layout">
          <div className="cfg-list">
            {papers.map((x) => (
              <button
                key={x.id}
                type="button"
                className={`cfg-item ${x.id === activeP ? 'active' : ''} ${x.enabled ? '' : 'off'}`}
                onClick={() => setActiveP(x.id)}
              >
                <div className="cfg-item-top">
                  <b>{x.id}</b>
                  <span>{x.name}</span>
                  {!x.enabled && <Tag tone="gray">停用</Tag>}
                </div>
                <div className="cfg-item-sub">
                  {x.strategy.type === 'fixed' ? `固定 ${x.strategy.questionIds.length} 题` : `随机抽 ${x.strategy.count} 题`}
                  {' · '}及格 {x.passScore}
                </div>
              </button>
            ))}
            <Button variant="soft" onClick={addPaper} className="cfg-add">+ 新增试卷</Button>
          </div>

          <div className="cfg-main">
            {!p ? (
              <Card title="未选择试卷"><p className="muted">左侧选择一张试卷开始配置。</p></Card>
            ) : (
              <Card title={`${p.id} ${p.name}`} extra={<Button variant="danger" onClick={removePaper}>删除试卷</Button>}>
                <div className="two-col">
                  <Field label="试卷名称" value={p.name} onChange={(v) => patchP({ name: v })} />
                  <SelectField
                    label="所属课程"
                    value={p.courseId}
                    options={courseOptions}
                    onChange={(v) => patchP({ courseId: v })}
                    placeholder="（不绑定课程）"
                  />
                </div>
                <Field label="说明" value={p.desc} onChange={(v) => patchP({ desc: v })} />
                <div className="three-col">
                  <NumberField label="限时（分钟）" value={p.durationMinutes} onChange={(v) => patchP({ durationMinutes: v })} min={0} max={180} hint="0 表示不限时" />
                  <NumberField label="及格线（百分制）" value={p.passScore} onChange={(v) => patchP({ passScore: v })} min={0} max={100} />
                  <NumberField label="参考次数上限" value={p.maxAttempts} onChange={(v) => patchP({ maxAttempts: v })} min={0} max={99} hint="0 表示不限次数" />
                </div>

                <SelectField
                  label="抽题策略"
                  value={p.strategy.type}
                  options={[{ id: 'fixed', text: '固定题目（每次同一套）' }, { id: 'random', text: '随机抽题（每次不同）' }]}
                  onChange={(v) => setStrategyType(v as 'fixed' | 'random')}
                  hint="待门店补充的题目永远不会进入抽题池。"
                />

                {p.strategy.type === 'fixed' ? (
                  <>
                    <MultiPick
                      label="题目"
                      options={questionOptions}
                      values={p.strategy.questionIds}
                      onChange={(v) => patchP({ strategy: { type: 'fixed', questionIds: v } })}
                    />
                    <div className="field">
                      <span className="field-label">题目分值权重（留空按 1 计）</span>
                      <div className="three-col">
                        {p.strategy.questionIds.map((id) => (
                          <NumberField
                            key={id}
                            label={id}
                            value={p.weights[id] ?? 1}
                            onChange={(v) => patchP({ weights: { ...p.weights, [id]: v } })}
                            min={0.5}
                            max={10}
                            step={0.5}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <NumberField
                      label="抽题数量"
                      value={p.strategy.count}
                      onChange={(v) => patchP({ strategy: { ...p.strategy as Extract<ExamPaper['strategy'], { type: 'random' }>, count: Math.max(1, v) } })}
                      min={1}
                      max={100}
                    />
                    <MultiPick
                      label="限定维度"
                      options={DIM_KEYS.map((d) => ({ id: d, text: d }))}
                      values={p.strategy.dims}
                      onChange={(v) => patchP({ strategy: { ...p.strategy as Extract<ExamPaper['strategy'], { type: 'random' }>, dims: v as DimKey[] } })}
                      hint="一个都不选 = 不限维度。"
                    />
                    <MultiPick
                      label="限定章节"
                      options={chapterOptions}
                      values={p.strategy.chapterIds}
                      onChange={(v) => patchP({ strategy: { ...p.strategy as Extract<ExamPaper['strategy'], { type: 'random' }>, chapterIds: v } })}
                      hint="一个都不选 = 不限章节。"
                    />
                    <ChipInput
                      label="限定标签"
                      values={p.strategy.tags}
                      onChange={(v) => patchP({ strategy: { ...p.strategy as Extract<ExamPaper['strategy'], { type: 'random' }>, tags: v } })}
                      hint="一个都不填 = 不限标签。"
                    />
                  </>
                )}

                <div className="field">
                  <span className="field-label">薄弱维度 → 推荐陪练场景（留空则用全局规则的映射）</span>
                  <div className="two-col">
                    {DIM_KEYS.map((d) => (
                      <Field
                        key={d}
                        label={d}
                        value={p.sceneByDim[d] || ''}
                        onChange={(v) => patchP({ sceneByDim: { ...p.sceneByDim, [d]: v } })}
                        placeholder="例如：S2 需求挖掘"
                      />
                    ))}
                  </div>
                </div>

                <Switch label="启用该试卷" checked={p.enabled} onChange={(v) => patchP({ enabled: v })} />
              </Card>
            )}
          </div>
        </div>
      )}

      {/* ============================ 考试记录 ============================ */}
      {tab === 'attempts' && (
        <Card title="考试记录">
          {attempts.length === 0 ? (
            <Empty text="还没有考试记录。导购在导购端完成一次考试后，这里会出现成绩、薄弱维度与推荐场景。" />
          ) : (
            <div className="dt-scroll">
              <table className="simple-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>导购</th>
                    <th>门店</th>
                    <th>试卷</th>
                    <th>得分</th>
                    <th>结果</th>
                    <th>薄弱维度</th>
                    <th>推荐陪练</th>
                    <th>用时</th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => (
                    <tr key={a.id}>
                      <td>{a.submittedAt ? new Date(a.submittedAt).toLocaleString('zh-CN') : '—'}</td>
                      <td>{a.guideName || a.guideId}</td>
                      <td>{a.storeName || '—'}</td>
                      <td>{a.paperName}</td>
                      <td><b>{a.score}</b></td>
                      <td><Tag tone={a.passed ? 'green' : 'red'}>{a.passed ? '通过' : '未通过'}</Tag></td>
                      <td>{a.weakDims.length ? a.weakDims.join('、') : '—'}</td>
                      <td>{a.recommendedScenes.length ? a.recommendedScenes.join('、') : '—'}</td>
                      <td>{a.durationSec ? `${Math.round(a.durationSec / 60)} 分钟` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
