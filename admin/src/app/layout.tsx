import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import { AppProvider } from '@/store';
import { Layout } from '@/components/ui';

export const metadata: Metadata = {
  title: '雅迪导购 AI 陪练 · 管理后台（原型）',
  description: '雅迪导购 AI 陪练 · 导购端（uni-app H5）+ 电脑管理后台（Next.js），共用同一套接口与云数据（原型，非雅迪官方系统）',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#E60012',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <meta name="format-detection" content="telephone=no" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      </head>
      <body>
        <AppProvider>
          <Layout>{children}</Layout>
        </AppProvider>
        <Script
          src="https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
