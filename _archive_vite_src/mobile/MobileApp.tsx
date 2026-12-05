import { useEffect, useState } from 'react';
import { api, type ApiRecord, type HealthInfo } from '../api/client';
import { createSession, customerTurn, scoreSession, type MobileSession, type MobileReport } from './engine';
import {
  getProfile, saveProfile as persistProfile, getPending, setPending,
  getCache, cacheRecord, addPending, reportToApi, type Profile,
} from './storage';
import type { Msg, Selection, Tab } from './types';
import Hall from './Hall';
import Train from './Train';
import Report from './Report';
import ProfilePage from './Profile';
import './mobile.css';

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'hall', label: '陪练大厅', icon: '◈' },
  { key: 'train', label: '对话训练', icon: '◉' },
  { key: 'report', label: '评分报告', icon: '▤' },
  { key: 'profile', label: '我的', icon: '◐' },
];

export default function MobileApp() {
  const [tab, setTab] = useState<Tab>('hall');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [session, setSession] = useState<MobileSession | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [report, setReport] = useState<MobileReport | null>(null);
  const [syncText, setSyncText] = useState('成绩同步状态：—');

  const [profile, setProfile] = useState<Profile>(() => getProfile());
  const [knowledge, setKnowledge] = useState<Record<string, Record<string, string>[]>>({});
  const [knowledgeText, setKnowledgeText] = useState('知识库：正在检测…');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [records, setRecords] = useState<ApiRecord[]>([]);
  const [recordsSource, setRecordsSource] = useState('—');
  const [pendingCount, setPendingCount] = useState(() => getPending().length);
  const [syncMsg, setSyncMsg] = useState('数据来自统一接口，电脑管理后台可查看');

  const loadRecords = () => {
    void api.listRecords({ limit: 100 }).then((r) => {
      setRecords(r.rows);
      setRecordsSource(r.source === 'cloud' ? '共享云端' : '本地持久层');
    }).catch((e: unknown) => {
      setRecords(getCache());
      setRecordsSource('本机缓存');
      setSyncMsg(`接口不可达，显示本机缓存：${e instanceof Error ? e.message : String(e)}`);
    });
  };

  useEffect(() => {
    void api.health().then(setHealth).catch((e: unknown) => {
      setSyncMsg(`后端接口未连通：${e instanceof Error ? e.message : String(e)}`);
    });
    void api.getKnowledge().then((r) => {
      setKnowledge(r.map);
      setKnowledgeText(r.tables ? `知识库：已同步 ${r.tables} 张云端表` : '知识库：使用随包终版数据');
    }).catch(() => setKnowledgeText('知识库：使用随包终版数据（接口未连通）'));
    loadRecords();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openSession = (sel: Selection) => {
    const s = createSession(sel.personaId, sel.sceneId, sel.difficulty);
    const first = customerTurn(s, '');
    setSession(s);
    setMessages([{ idx: 0, role: 'customer', who: `${s.persona.name}（顾客）`, text: first.text }]);
    setReport(null);
    setSyncText('成绩同步状态：—');
    setTab('train');
  };

  const start = (sel: Selection) => { setSelection(sel); openSession(sel); };
  const restart = () => { if (selection) openSession(selection); else setTab('hall'); };

  const finish = () => {
    if (!session) return;
    const r = scoreSession(session);
    setReport(r);
    setTab('report');
    setSyncText('正在写入共享数据层…');
    const payload = reportToApi(r, profile);
    void api.createRecord(payload).then((res) => {
      cacheRecord(res.record);
      setSyncText(res.synced
        ? '✓ 成绩已写入共享云数据库，电脑管理后台可查看'
        : '✓ 成绩已写入本地持久层，云端恢复后自动回补');
      loadRecords();
    }).catch((e: unknown) => {
      addPending(payload);
      setPendingCount(getPending().length);
      setSyncText(`⚠ 接口未连通，已暂存本手机，可在「我的」重试同步（${e instanceof Error ? e.message : String(e)}）`);
    });
  };

  const send = (text: string) => {
    if (!session) return;
    const msgs = [...messages, { idx: messages.length, role: 'guide' as const, who: '我（导购）', text }];
    setMessages(msgs);
    if (text === '结束训练') {
      session.guideTexts.push('结束训练');
      setSession({ ...session });
      finish();
      return;
    }
    const res = customerTurn(session, text);
    let customerText = res.text;
    // 电脑后台导入的导购 QA 下发后，异议轮次直接问该表的「客户问题」。
    const qaRows = knowledge.qa || [];
    if (res.kind === 'objection' && qaRows.length) {
      const q = qaRows[(session.objectionCursor - 1 + qaRows.length) % qaRows.length];
      const extra = q && (q.question || q['客户问题'] || '');
      if (extra) customerText = String(extra);
    }
    setMessages([...msgs, {
      idx: msgs.length, role: 'customer', who: `${session.persona.name}（顾客）`, text: customerText,
    }]);
    setSession({ ...res.state });
  };

  const retrySync = () => {
    const list = getPending();
    const left: typeof list = [];
    void (async () => {
      for (const rec of list) {
        try { await api.createRecord(rec); }
        catch { left.push(rec); }
      }
      setPending(left);
      setPendingCount(left.length);
      setSyncMsg(left.length ? `还剩 ${left.length} 条未同步` : '全部已同步到共享数据层');
      loadRecords();
    })();
  };

  const profileReady = !!(profile.guideName && profile.storeName);

  return (
    <div className="m-app">
      <header className="m-header">
        <div>
          <div className="m-header-title">雅迪导购 AI 陪练</div>
          <div className="m-header-sub">手机 H5 端 · 非雅迪官方系统</div>
        </div>
        <a className="m-header-link" href="?view=admin">电脑版</a>
      </header>

      <main className="m-content">
        {tab === 'hall' && (
          <Hall knowledgeText={knowledgeText} profileReady={profileReady} onStart={start} />
        )}
        {tab === 'train' && (
          <Train
            session={session} messages={messages} profileReady={profileReady}
            onSend={send} onRestart={restart} onFinish={finish} onGoHall={() => setTab('hall')}
          />
        )}
        {tab === 'report' && (
          <Report report={report} syncText={syncText} onGoHall={() => setTab('hall')} onAgain={restart} />
        )}
        {tab === 'profile' && (
          <ProfilePage
            profile={profile}
            onSaveProfile={(p) => { persistProfile(p); setProfile(p); }}
            records={records} recordsSource={recordsSource} pendingCount={pendingCount}
            onRefresh={loadRecords} onRetry={retrySync} health={health} syncMsg={syncMsg}
          />
        )}
      </main>

      <nav className="m-tabbar">
        {TABS.map((t) => (
          <button key={t.key} className={`m-tab ${tab === t.key ? 'on' : ''}`} onClick={() => setTab(t.key)}>
            <span className="m-tab-icon">{t.icon}</span>
            <span className="m-tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
