'use client';

import React from 'react';
import Link from 'next/link';
import { MENU, DEMO_MENU } from '../config';
import { useApp } from '../store';

export function Button({
  children, onClick, variant = 'primary', disabled, title, className = '',
}: {
  children: React.ReactNode; onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'soft'; disabled?: boolean;
  title?: string; className?: string;
}) {
  return (
    <button type="button" className={`btn btn-${variant} ${className}`} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function Card({ title, extra, children, className = '' }: {
  title?: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || extra) && <div className="card-head"><h3>{title}</h3><div>{extra}</div></div>}
      {children}
    </section>
  );
}

export function Tag({ children, tone = 'gray' }: { children: React.ReactNode; tone?: 'red' | 'green' | 'amber' | 'gray' | 'dark' }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty"><div className="empty-icon">▤</div><p>{text}</p></div>;
}

export function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <div className="modal-mask" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="关闭">✕</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, value, onChange, placeholder, multiline, type = 'text', hint }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; multiline?: boolean; type?: string; hint?: string;
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {multiline ? (
        <textarea value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} rows={4} />
      ) : (
        <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { route, navigate, settings, cloudInfo } = useApp();
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">雅</div>
          <div>
            <div className="brand-title">导购 AI 陪练</div>
            <div className="brand-sub">原型 · 非雅迪官方系统</div>
          </div>
        </div>
        <nav className="nav">
          {MENU.map((m) => (
            <button key={m.route} className={`nav-item ${route === m.route ? 'active' : ''}`} onClick={() => navigate(m.route)}>
              <span className="nav-icon">{m.icon}</span><span>{m.label}</span>
            </button>
          ))}
        </nav>
        <div className="demo-nav" style={{ marginTop: 16 }}>
          <div style={{ fontSize: 12, color: '#999', padding: '12px 16px 4px' }}>导购端演示（本地验收）</div>
          {DEMO_MENU.map((m) => (
            <button key={m.route} className={`nav-item ${route === m.route ? 'active' : ''}`} onClick={() => navigate(m.route)}>
              <span className="nav-icon">{m.icon}</span><span>{m.label}</span>
            </button>
          ))}
        </div>
        <div className="sidebar-foot">
          <span className="dot" /> 电脑管理后台 · {cloudInfo.connected ? '统一接口已连通' : '后端服务未启动'}
          <div className="sidebar-user">导购端（uni-app）与电脑后台共用同一套接口 / 云数据</div>
          {settings.learner && <div className="sidebar-user">本地学员：{settings.learner}</div>}
          <div className="sidebar-user"><Link href="/guide/" style={{ color: '#ff8a90' }}>打开导购端 H5 →</Link></div>
        </div>
      </aside>
      <main className="main">
        <div className="mobile-bar">
          <span className="mobile-brand">雅迪导购 AI 陪练</span>
          <span className="mobile-tag">原型</span>
        </div>
        <div className="mobile-nav">
          {MENU.map((m) => (
            <button key={m.route} className={`mobile-nav-item ${route === m.route ? 'active' : ''}`} onClick={() => navigate(m.route)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="content">{children}</div>
        <footer className="footer">原型，非雅迪官方系统 · 车型/价格/续航/质保/上牌等资料均为占位，以官方参数表、保修卡、门店当日政策与当地交管规定为准 · <Link href="/guide/">打开导购端 H5</Link></footer>
      </main>
    </div>
  );
}

export function PageHead({ title, desc, extra }: { title: string; desc?: string; extra?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{desc && <p>{desc}</p>}</div>
      {extra && <div className="page-head-extra">{extra}</div>}
    </div>
  );
}
