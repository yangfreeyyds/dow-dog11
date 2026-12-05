'use client';

import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { createSession, openingLine, nextCustomerReply } from '../mock/customerEngine';
import { scoreSession } from '../mock/scoreEngine';
import { llmChat } from '../api/chat';
import { api } from '../api/client';
import type { LlmMessage } from '../api/chat';
import { Card, PageHead, Tag, Button } from '../components/ui';
import type { Row, ChatMessage, Report, Settings, SessionState } from '../types';
import type { GlobalRules, SceneConfig } from '../types/config';
import { WEAK_THRESHOLD } from '../config';

const SYSTEM_PROMPT = `你是「雅迪导购陪练官」模式A：演到店顾客。每次只说1到2句大白话，一次只抛一个问题或情绪；不替导购说话、不点评、不教学、不报参数数字；不主动交代里程/载人/充电/预算/上牌信息，被问到才一点点说；每轮留一个疑问或价格犹豫；记住导购承诺、专抓前后矛盾；导购越权承诺立刻追问「这话能写进合同吗」；不出戏、不解释规则、不加旁白括号。车型、价格、续航、质保、上牌一律以门店知识库为准，库里没有只说【以官方参数为准】【以门店当日政策为准】【以保修卡条款为准】【以当地交管规定为准】【待门店确认】。`;

const QUICK = ['结束训练', '重练', '难度+', '难度-', '暂停', '返回大厅'];

function buildRecord(report: Report, settings: Settings, session: SessionState, weakThreshold = WEAK_THRESHOLD): Row {
  const dims = report.dimensions;
  const handed = /转店长|售后专员|转人工|店长出面|专人处理|对接售后/.test(session.guideTurns.join(''));
  return {
    id: `R${Date.now()}`, sessionId: `SS${Date.now()}`, date: report.meta.date,
    learner: settings.learner || '未填写', store: settings.store || '未填写',
    persona: `${report.meta.personaId} ${report.meta.personaName}`,
    scene: `${report.meta.sceneId} ${report.meta.sceneName}`,
    minutes: String(report.meta.minutes), turns: String(report.meta.turns),
    total: String(report.totalScore),
    d1: String(dims[0]?.score ?? 0), d2: String(dims[1]?.score ?? 0), d3: String(dims[2]?.score ?? 0),
    d4: String(dims[3]?.score ?? 0), d5: String(dims[4]?.score ?? 0),
    weak: dims.filter((d) => d.score < weakThreshold).map((d) => d.key).join('、') || '无',
    redlineFlag: report.redLines.length ? '有' : '无',
    redlineDetail: report.redLines.join('、') || '—',
    handoff: handed ? '是' : '否', passed: report.passed ? '是' : '否',
    scoreBy: settings.dataMode === 'api' ? 'AI' : '规则模拟',
    recommend: report.recommendTraining,
    reportJson: `本地报告#${report.meta.date}#${report.meta.personaId}`,
    problems: report.problems.join(' / ').slice(0, 400),
    scripts: report.improvedScripts.join(' / '),
    remark: '数据仅存当前浏览器；纯静态模式报告 JSON 存引用而非文件名',
  };
}

export default function Train() {
  const { tables, settings, trainConfig, setTrainConfig, session, setSession, messages, setMessages,
    setReport, addRecord, navigate } = useApp();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  // 后台配置：演示模式与导购端、实时语音共用同一份规则与场景配置
  const [rules, setRules] = useState<GlobalRules | undefined>(undefined);
  const [sceneConfigs, setSceneConfigs] = useState<SceneConfig[]>([]);
  useEffect(() => {
    void api.getConfig().then((r) => setRules(r.rules)).catch(() => { /* 用引擎默认值 */ });
    void api.getScenes().then((r) => setSceneConfigs(r.scenes)).catch(() => { /* 用引擎默认值 */ });
  }, []);

  const personas = tables.personas || [];
  const scenes = tables.scenes || [];
  const persona = personas.find((p) => p.id === trainConfig.personaId) || personas[0];
  const scene = scenes.find((s) => s.id === trainConfig.sceneId) || scenes[0];
  const sceneConfig = sceneConfigs.find((s) => s.id === scene?.id);

  useEffect(() => {
    if (session) return;
    if (!persona || !scene) {
      setMessages([{ role: 'system', text: '知识库缺少客户人设或场景剧本，请先到「知识库管理」导入 CSV。' }]);
      return;
    }
    const s = createSession(persona, scene, trainConfig.difficulty);
    setSession(s);
    setMessages([{ role: 'customer', text: openingLine(scene, trainConfig.difficulty, sceneConfig), turn: 0 }]);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    boxRef.current?.scrollTo({ top: boxRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const finish = () => {
    if (!session || !persona || !scene) return;
    const report = scoreSession(session, {
      persona, scene, pressures: tables.pressures || [],
      learner: settings.learner || '未填写', store: settings.store || '未填写',
      rules, sceneConfig,
    });
    setReport(report);
    addRecord(buildRecord(report, settings, session, rules?.weakThreshold ?? WEAK_THRESHOLD));
    navigate('report');
  };

  const quick = (cmd: string) => {
    if (cmd === '结束训练') { finish(); return; }
    if (cmd === '重练') { setSession(null); setMessages([]); setInput(''); return; }
    if (cmd === '返回大厅') { navigate('hall'); return; }
    if (cmd === '暂停') { setMessages((p) => [...p, { role: 'system', text: '已暂停。继续聊，还是直接评分？' }]); return; }
    if (cmd === '难度+' || cmd === '难度-') {
      if (!session) return;
      const d = Math.max(1, Math.min(5, session.difficulty + (cmd === '难度+' ? 1 : -1)));
      setSession({ ...session, difficulty: d });
      setMessages((p) => [...p, { role: 'system', text: `难度已调整为 ${d} 档。` }]);
    }
  };

  const send = async (override?: string) => {
    const text = (override ?? input).trim();
    if (!text || !session || busy || !persona || !scene) return;
    if (/^(结束训练|开始评分|评分|出报告)$/.test(text)) { finish(); setInput(''); return; }
    if (/^(重练|再练一次)$/.test(text)) { quick('重练'); return; }
    if (/^(暂停)$/.test(text)) { quick('暂停'); setInput(''); return; }
    if (/^(难度\+|难度-)$/.test(text)) { quick(text); setInput(''); return; }
    if (/^换成P0\d/.test(text)) {
      const id = text.match(/P0\d/)?.[0];
      const p = personas.find((x) => x.id === id);
      if (p) { setTrainConfig({ ...trainConfig, personaId: p.id, difficulty: Number(p.difficulty) || 3 }); setSession(null); setMessages([]); }
      setInput(''); return;
    }
    if (/^练S\d/.test(text)) {
      const id = text.match(/S\d/)?.[0];
      if (scenes.some((s) => s.id === id)) { setTrainConfig({ ...trainConfig, sceneId: id! }); setSession(null); setMessages([]); }
      setInput(''); return;
    }

    const guideMsg: ChatMessage = { role: 'guide', text, turn: session.turn + 1 };
    setMessages((p) => [...p, guideMsg]);
    setInput('');
    setBusy(true);

    const res = nextCustomerReply(session, text, {
      persona, scene, pressures: tables.pressures || [], qa: tables.qa || [],
      rules, sceneConfig,
    });
    setSession(res.state);
    let reply = res.reply;

    if (settings.dataMode === 'api' && settings.baseUrl.trim()) {
      const history: LlmMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages.slice(-8).map((m) => ({
          role: (m.role === 'guide' ? 'user' : 'assistant') as 'user' | 'assistant', content: m.text,
        })),
        { role: 'user', content: text },
      ];
      const llm = await llmChat(history, settings);
      if (llm) reply = llm.replace(/\s+/g, ' ').slice(0, 120);
    }
    setMessages((p) => [...p, { role: 'customer', text: reply, turn: res.state.turn, note: res.note }]);
    setBusy(false);
  };

  const minutes = session ? Math.max(1, Math.round((Date.now() - session.startAt) / 60000)) : 0;

  return (
    <>
      <PageHead title="对话训练" desc="顾客一次只说 1–2 句，会砍价、会质疑、会抓你前后矛盾" extra={<Tag tone="red">模式A · 顾客模拟</Tag>} />

      <Card className="train-head">
        <div className="train-meta">
          <span>人设 <b>{persona?.id} {persona?.name}</b></span>
          <span>场景 <b>{session?.sceneId || trainConfig.sceneId} {session?.sceneName || scene?.name}</b></span>
          <span>难度 <b>{session?.difficulty ?? trainConfig.difficulty}/5</b></span>
          <span>轮数 <b>{session?.turn ?? 0}</b></span>
          <span>用时 <b>{minutes}</b> 分</span>
          {settings.dataMode === 'api' && <Tag tone="amber">接口模式（失败自动回退本地模拟）</Tag>}
        </div>
        <Button variant="danger" onClick={finish}>结束训练，生成报告</Button>
      </Card>

      <div className="chat-box" ref={boxRef}>
        {messages.map((m, i) => (
          <div key={i} className={`msg msg-${m.role}`}>
            {m.role === 'system' ? <div className="msg-system">{m.text}</div> : (
              <>
                <div className="msg-avatar">{m.role === 'guide' ? '导' : '客'}</div>
                <div className="msg-col">
                  <div className="msg-bubble">{m.text}</div>
                  {m.note && <div className="msg-note">{m.note}</div>}
                </div>
              </>
            )}
          </div>
        ))}
        {busy && <div className="msg msg-customer"><div className="msg-avatar">客</div><div className="msg-bubble typing">…</div></div>}
      </div>

      <div className="quick-row">
        <span className="muted">快捷指令</span>
        {QUICK.map((q) => <button key={q} className="chip chip-sm" onClick={() => quick(q)}>{q}</button>)}
      </div>

      <div className="input-row">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }}
          placeholder="以导购身份回复顾客…（回车发送，Shift+回车换行；发送「结束训练」出报告）"
          rows={3}
        />
        <div className="input-actions">
          <Button onClick={() => void send()} disabled={busy || !input.trim()}>发送</Button>
          <Button variant="soft" disabled title="二期实现">语音（二期）</Button>
        </div>
      </div>
      <p className="hint">
        指令：换人设发「换成P06」，单练一段发「练S7」，难度加减发「难度+ / 难度-」，暂停发「暂停」。
        车型/价格/续航/质保/上牌等真实资料均为占位，请勿在训练中编造数字。
      </p>
    </>
  );
}
