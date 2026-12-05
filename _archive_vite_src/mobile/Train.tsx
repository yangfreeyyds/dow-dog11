import { useEffect, useRef, useState } from 'react';
import type { MobileSession } from './engine';
import type { Msg } from './types';

export default function Train({
  session, messages, profileReady, onSend, onRestart, onFinish, onGoHall,
}: {
  session: MobileSession | null;
  messages: Msg[];
  profileReady: boolean;
  onSend: (text: string) => void;
  onRestart: () => void;
  onFinish: () => void;
  onGoHall: () => void;
}) {
  const [input, setInput] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  if (!session) {
    return (
      <div className="m-page">
        <div className="m-empty">请先到「陪练大厅」选人设和场景</div>
        <button className="m-btn-red" onClick={onGoHall}>去陪练大厅</button>
      </div>
    );
  }

  const askedCount = Object.keys(session.asked).filter((k) => session.asked[k]).length;
  const submit = () => {
    const t = input.trim();
    if (!t) return;
    setInput('');
    onSend(t);
  };

  return (
    <div className="m-page m-train-page">
      <section className="m-card m-row">
        <div>
          <div className="m-title">{session.persona.name} · {session.scene.name}</div>
          <div className="m-sub">难度 {session.difficulty} · 第 {session.turn} 轮 · {askedCount}/5 问已覆盖</div>
        </div>
        <span className="m-tag">训练中</span>
      </section>

      {!profileReady && <div className="m-notice">未填学员/门店，成绩会记为「待补充」。可在「我的」补填。</div>}

      <div className="m-chat" ref={boxRef}>
        {messages.map((m) => (
          <div key={m.idx} className={`m-bubble ${m.role}`}>
            <span className="m-who">{m.who}</span>
            <span className="m-txt">{m.text}</span>
          </div>
        ))}
      </div>

      <div className="m-inputbar">
        <input
          className="m-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          placeholder="用平时卖车的话回顾客…"
          enterKeyHint="send"
        />
        <button className="m-send" onClick={submit}>发送</button>
      </div>

      <div className="m-row" style={{ marginTop: 12 }}>
        <button className="m-btn-ghost" style={{ flex: 1, marginRight: 10 }} onClick={onRestart}>重练</button>
        <button className="m-btn-red" style={{ flex: 1 }} onClick={onFinish}>结束训练，生成报告</button>
      </div>
      <p className="m-footer">顾客每轮只说 1–2 句；踩红线会连追两轮；发「结束训练」也可收尾。</p>
    </div>
  );
}
