import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Row, Report, TrainConfig, Settings, ChatMessage, SessionState } from './types';
import {
  loadTables, saveTable, loadSettings, saveSettings,
  loadLastReport, saveLastReport, appendRecord, resetAll,
} from './storage/db';
import { checkCloud, fetchCloudRecords, pushLocalRecord, deleteSharedRecord, type CloudStatus } from './storage/cloud';

type Tables = Record<string, Row[]>;

interface AppStore {
  route: string;
  navigate: (r: string) => void;
  tables: Tables;
  setTable: (id: string, rows: Row[]) => void;
  resetTables: () => void;
  records: Row[];
  cloudInfo: CloudStatus;
  refreshCloud: () => void;
  settings: Settings;
  updateSettings: (s: Settings) => void;
  trainConfig: TrainConfig;
  setTrainConfig: (c: TrainConfig) => void;
  report: Report | null;
  setReport: (r: Report | null) => void;
  messages: ChatMessage[];
  setMessages: (m: ChatMessage[] | ((p: ChatMessage[]) => ChatMessage[])) => void;
  session: SessionState | null;
  setSession: (s: SessionState | null) => void;
  addRecord: (row: Row) => void;
  removeRecord: (row: Row) => void;
}

const Ctx = createContext<AppStore | null>(null);
export const useApp = (): AppStore => {
  const v = useContext(Ctx);
  if (!v) throw new Error('AppProvider missing');
  return v;
};

const currentRoute = () => (window.location.hash.replace(/^#\/?/, '') || 'dashboard');

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState(currentRoute);
  const [tables, setTables] = useState<Tables>(() => loadTables());
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [report, setReportState] = useState<Report | null>(() => loadLastReport());
  const [trainConfig, setTrainConfig] = useState<TrainConfig>({ personaId: 'P01', sceneId: 'S1', difficulty: 3 });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [session, setSession] = useState<SessionState | null>(null);

  // 最终形态：成绩优先读共享云端（手机小程序写入），未连通时回退本机记录。
  const [cloudRows, setCloudRows] = useState<Row[] | null>(null);
  const [cloudInfo, setCloudInfo] = useState<CloudStatus>({ connected: false, message: '正在检测共享云端…' });

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) window.location.hash = '#/dashboard';
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const syncCloud = useCallback(() => {
    checkCloud().then((s) => {
      setCloudInfo(s);
      if (s.connected) fetchCloudRecords().then((r) => { if (r.ok) setCloudRows(r.rows); });
    });
  }, []);

  useEffect(() => { syncCloud(); }, [syncCloud]);

  const navigate = useCallback((r: string) => {
    window.location.hash = `#/${r}`;
    setRoute(r);
    window.scrollTo({ top: 0 });
  }, []);

  const setTable = useCallback((id: string, rows: Row[]) => {
    saveTable(id, rows);
    setTables((prev) => ({ ...prev, [id]: rows }));
  }, []);

  const resetTables = useCallback(() => {
    const seed = resetAll();
    setTables(seed);
    setReportState(null);
    setSession(null);
    setMessages([]);
  }, []);

  const updateSettings = useCallback((s: Settings) => {
    saveSettings(s);
    setSettings(s);
  }, []);

  const setReport = useCallback((r: Report | null) => {
    setReportState(r);
    if (r) saveLastReport(r);
  }, []);

  const addRecord = useCallback((row: Row) => {
    appendRecord(row);
    setTables((prev) => ({ ...prev, records: [row, ...(prev.records || [])] }));
    // 演示模式成绩也走统一接口写入共享数据层，手机 H5 与管理后台看到的是同一份数据。
    void pushLocalRecord(row).then((r) => { if (r.ok) syncCloud(); });
  }, [syncCloud]);

  const removeRecord = useCallback((row: Row) => {
    const id = String(row.recordId || row.id || '');
    setTables((prev) => {
      const next = (prev.records || []).filter((r) => String(r.recordId || r.id || '') !== id);
      saveTable('records', next);
      return { ...prev, records: next };
    });
    void deleteSharedRecord(id).then((r) => { if (r.ok) syncCloud(); });
  }, [syncCloud]);

  // 云端行 + 本机演示行合并去重：既不会因为云端为空而隐藏本机记录，也不会重复显示。
  const records = useMemo(() => {
    const local = tables.records || [];
    if (cloudRows === null) return local;
    const map = new Map<string, Row>();
    local.forEach((r) => map.set(String(r.id || r.recordId || ''), r));
    cloudRows.forEach((r) => map.set(String(r.id || r.recordId || ''), r));
    return Array.from(map.values());
  }, [cloudRows, tables.records]);

  return (
    <Ctx.Provider value={{
      route, navigate, tables, setTable, resetTables, records, cloudInfo, refreshCloud: syncCloud,
      settings, updateSettings, trainConfig, setTrainConfig, report, setReport,
      messages, setMessages, session, setSession, addRecord, removeRecord,
    }}>
      {children}
    </Ctx.Provider>
  );
}
