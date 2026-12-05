'use client';

import { useState } from 'react';
import { useApp } from '../store';
import { Card, PageHead, Tag, Button } from '../components/ui';
import type { Row } from '../types';

const findById = (rows: Row[], id: string) => rows.find((r) => r.id === id);

export default function Hall() {
  const { tables, setTrainConfig, setSession, setMessages, navigate } = useApp();
  const personas = tables.personas || [];
  const scenes = tables.scenes || [];
  const [personaId, setPersonaId] = useState(personas[0]?.id || 'P01');
  const [sceneId, setSceneId] = useState(scenes[0]?.id || 'S1');
  const [delta, setDelta] = useState(0);

  const persona = findById(personas, personaId) || personas[0];
  const baseDiff = Number(persona?.difficulty || 3) || 3;
  const difficulty = Math.max(1, Math.min(5, baseDiff + delta));

  const start = () => {
    if (!persona) return;
    setTrainConfig({ personaId: persona.id, sceneId, difficulty });
    setSession(null);
    setMessages([]);
    navigate('train');
  };

  return (
    <>
      <PageHead title="陪练大厅" desc="挑一个客户、一个场景，10 分钟被真顾客磨一遍" extra={<Tag tone="red">终版 7 人设 · 8 场景</Tag>} />

      {personas.length === 0 ? (
        <Card><p>知识库里没有客户人设，请先到「知识库管理」导入《雅迪陪练官_客户人设表.csv》。</p><Button onClick={() => navigate('knowledge')}>去导入</Button></Card>
      ) : (
        <>
          <Card title="① 选客户人设" extra={<span className="muted">点击卡片选择，不说就默认 P01 王哥</span>}>
            <div className="persona-grid">
              {personas.map((p, i) => (
                <button key={p.id || i} className={`persona-card ${personaId === p.id ? 'selected' : ''}`} onClick={() => { setPersonaId(p.id); setDelta(0); }}>
                  <div className="persona-top">
                    <span className="persona-id">{p.id}</span>
                    <Tag tone={Number(p.difficulty) >= 4 ? 'red' : 'gray'}>难度 {p.difficulty || '—'}</Tag>
                  </div>
                  <div className="persona-name">{p.name}</div>
                  <div className="persona-identity">{p.identity}</div>
                  <div className="persona-need">{p.coreNeed}</div>
                  <div className="persona-budget">预算：{p.budget}</div>
                </button>
              ))}
            </div>
          </Card>

          <div className="two-col">
            <Card title="② 选场景" extra={<span className="muted">S1–S8</span>}>
              <div className="chip-wrap">
                {scenes.map((s) => (
                  <button key={s.id} className={`chip ${sceneId === s.id ? 'active' : ''}`} onClick={() => setSceneId(s.id)}>
                    {s.id} {s.name}
                  </button>
                ))}
              </div>
              {scenes.length > 0 && (
                <div className="scene-preview">
                  <b>顾客第一句话：</b>{findById(scenes, sceneId)?.opening || '—'}
                  <div className="muted">场景目标：{findById(scenes, sceneId)?.goal || '—'}</div>
                </div>
              )}
            </Card>

            <Card title="③ 难度" extra={<span className="muted">来自人设表，可 ±1 档</span>}>
              <div className="diff-row">
                <Button variant="ghost" onClick={() => setDelta((d) => Math.max(-2, d - 1))}>难度 −</Button>
                <div className="diff-value">{difficulty}<span>/5</span></div>
                <Button variant="ghost" onClick={() => setDelta((d) => Math.min(2, d + 1))}>难度 +</Button>
              </div>
              <p className="hint">
                难度 2–3 正常磨；4 反复横跳、翻别家报价、起身要走；5 先发火、质疑动机、随时准备投诉。难度 5 不当场成交。
              </p>
              <div className="start-box">
                <div className="start-summary">本轮：<b>{persona?.id} {persona?.name}</b> · {sceneId} · 难度 {difficulty}</div>
                <Button onClick={start}>开始训练 →</Button>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
