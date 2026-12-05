'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Row, Report, TrainConfig, Settings, ChatMessage, SessionState } from './types';
import {
  loadTables, saveTable, loadSettings, saveSettings,
  loadLastReport, saveLastReport, appendRecord, resetAll,
} from './storage/db';
import { checkCloud, fetchCloudRecords, pushLocalRecord, deleteSharedRecord, type CloudStatus } from './storage/cloud';
import { ROUTE_PATHS, routeKeyFromPath } from './config';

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

export function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const route = routeKeyFromPath(pathname || '/');

  // 本机数据（localStorage）只能在浏览器读：SSR 阶段先给空值，挂载后再灌入，避免 hydration 不一致
  const [hydrated, setHydrated] = useState(false);
  const [tables, setTables] = useState<Tables>({});
  const [settings, setSettings] = useState<Settings>({
    learner: '', store: '', dataMode: 'local', baseUrl: '', model: '', apiKey: '',
  });
  const [report, setReportState] = useState<Report | null>(null);
  const [trainConfig, setTrainConfig] = useState<TrainConfig>({ personaId: 'P01', sceneId: 'S1', difficulty: 3 });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [session, setSession] = useState<SessionState | null>(null);

  // 成绩优先读统一接口（导购端写入），未连通时回退本机记录。
  const [cloudRows, setCloudRows] = useState<Row[] | null>(null);
  const [cloudInfo, setCloudInfo] = useState<CloudStatus>({ connected: false, message: '正在检测统一接口…' });

  useEffect(() => {
    setTables(loadTables());
    setSettings(loadSettings());
    setReportState(loadLastReport());
    setHydrated(true);
  }, []);

  const syncCloud = useCallback(() => {
    checkCloud().then((s) => {
      setCloudInfo(s);
      if (s.connected) fetchCloudRecords().then((r) => { if (r.ok) setCloudRows(r.rows); });
    });
  }, []);

  useEffect(() => { if (hydrated) syncCloud(); }, [hydrated, syncCloud]);

  const navigate = useCallback((r: string) => {
    router.push(ROUTE_PATHS[r] || '/');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  }, [router]);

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
    // 演示模式成绩也走统一接口写入共享数据层，导购端与管理后台看到的是同一份数据。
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

  if (!hydrated) {
    return <div className="boot">正在加载管理后台…</div>;
  }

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
