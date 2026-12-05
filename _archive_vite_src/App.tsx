import type { ReactNode } from 'react';
import { useApp } from './store';
import { Layout } from './components/ui';
import Dashboard from './pages/Dashboard';
import Hall from './pages/Hall';
import Train from './pages/Train';
import ReportPage from './pages/Report';
import Knowledge from './pages/Knowledge';
import Records from './pages/Records';
import SettingsPage from './pages/Settings';
import StoreData from './pages/StoreData';

export default function App() {
  const { route } = useApp();
  const pages: Record<string, ReactNode> = {
    dashboard: <Dashboard />,
    hall: <Hall />,
    train: <Train />,
    report: <ReportPage />,
    knowledge: <Knowledge />,
    records: <Records />,
    storeData: <StoreData />,
    settings: <SettingsPage />,
  };
  return <Layout>{pages[route] || pages.dashboard}</Layout>;
}
