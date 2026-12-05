import { useState } from 'react';
import { PERSONAS, SCENES } from './data';
import type { Selection } from './types';

export default function Hall({
  knowledgeText, profileReady, onStart,
}: {
  knowledgeText: string;
  profileReady: boolean;
  onStart: (s: Selection) => void;
}) {
  const [personaId, setPersonaId] = useState(PERSONAS[0]?.id || 'P01');
  const [sceneId, setSceneId] = useState(SCENES[0]?.id || 'S1');
  const [difficulty, setDifficulty] = useState(PERSONAS[0]?.difficulty || 3);

  const persona = PERSONAS.find((p) => p.id === personaId) || PERSONAS[0];
  const scene = SCENES.find((s) => s.id === sceneId) || SCENES[0];

  const pickPersona = (id: string) => {
    const p = PERSONAS.find((x) => x.id === id);
    setPersonaId(id);
    if (p) setDifficulty(p.difficulty);
  };

  return (
    <div className="m-page">
      <div className="m-notice">原型，非雅迪官方系统。车型、价格、续航、质保、上牌等资料均为「待补充（以官方/门店为准）」——不编数字、不打包票。</div>
      <div className="m-sub" style={{ margin: '-8px 0 14px' }}>{knowledgeText}</div>

      <section className="m-card">
        <h3 className="m-title">① 选顾客人设</h3>
        <p className="m-sub">终版 7 个人设 P01–P07（难度自动带入）</p>
        <div className="m-pgrid">
          {PERSONAS.map((p) => (
            <button key={p.id} className={`m-pcard ${p.id === personaId ? 'on' : ''}`} onClick={() => pickPersona(p.id)}>
              <span className="m-pname">{p.name}</span>
              <span className="m-pid">{p.id} · 难度{p.difficulty}</span>
              <span className="m-pdesc">{p.identity.length > 18 ? p.identity.slice(0, 18) + '…' : p.identity}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="m-card">
        <h3 className="m-title">② 选场景</h3>
        <p className="m-sub">终版 8 个剧本 S1–S8</p>
        <div className="m-sgrid">
          {SCENES.map((s) => (
            <button key={s.id} className={`m-scard ${s.id === sceneId ? 'on' : ''}`} onClick={() => setSceneId(s.id)}>
              {s.id} {s.name}
            </button>
          ))}
        </div>
        {scene && <p className="m-sub" style={{ marginTop: 12 }}>顾客第一句话：{scene.firstLine}</p>}
      </section>

      <section className="m-card">
        <div className="m-row"><h3 className="m-title">③ 难度</h3><b className="m-red">{difficulty} / 5</b></div>
        <div className="m-row" style={{ marginTop: 12 }}>
          <button className="m-btn-ghost" style={{ flex: 1, marginRight: 10 }} onClick={() => setDifficulty((d) => Math.max(1, d - 1))}>难度 −</button>
          <button className="m-btn-ghost" style={{ flex: 1 }} onClick={() => setDifficulty((d) => Math.min(5, d + 1))}>难度 +</button>
        </div>
        <p className="m-sub" style={{ marginTop: 12 }}>难度 4/5 加入「要走 / 发火 / 质疑」；连续两轮敷衍会升情绪档。</p>
      </section>

      {!profileReady && <div className="m-notice">未填学员 / 门店，成绩会记为「待补充」。可在「我的」补填。</div>}

      <section className="m-card m-summary">
        <b>本轮：{persona?.name}</b> · {scene?.name} · 难度 {difficulty}
      </section>

      <button className="m-btn-red" onClick={() => onStart({ personaId, sceneId, difficulty })}>开始训练</button>
      <p className="m-footer">雅迪导购 AI 陪练 · 手机 H5 端（原型）</p>
    </div>
  );
}
