'use client';

import { useState } from 'react';
import { useApp } from '../store';
import { Card, PageHead, Tag, Button, Field, Modal } from '../components/ui';

export default function SettingsPage() {
  const { settings, updateSettings, resetTables, cloudInfo, refreshCloud, navigate } = useApp();
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const set = (k: keyof typeof draft, v: string) => { setDraft((d) => ({ ...d, [k]: v })); setSaved(false); };

  return (
    <>
      <PageHead title="系统与同步" desc="统一后端接口 · 共享云数据 · 对话引擎 · 训练身份 · 本地数据" extra={<Tag tone="amber">原型，非雅迪官方系统</Tag>} />

      <Card title="统一后端接口与共享数据" extra={<Button variant="ghost" onClick={refreshCloud}>重新检测</Button>}>
        <p className={cloudInfo.connected ? 'score-good' : 'score-bad'}>{cloudInfo.connected ? '● 已连通' : '● 未连通'}</p>
        <p className="hint">{cloudInfo.message}</p>
        <p className="hint">前后端分离：手机 H5 与电脑管理后台都调用同一套 <b>/api/*</b> 接口，后端连接共享云应用 wbapp_waJR5D091g1xJ5SpGVI46X 的同一组数据表。启动命令：<code>npm run serve</code>（后端 8787 端口，同源托管前端）；开发模式由 Vite 代理 /api。</p>
        <p className="hint">接口清单：/api/health、/api/stats、/api/records（增删改查）、/api/knowledge（读写）。</p>
        <div className="btn-row"><Button variant="soft" onClick={() => navigate('storeData')}>门店资料与数据同步</Button></div>
      </Card>

      <div className="two-col">
        <Card title="训练身份（写入成绩后台）">
          <Field label="学员（姓名或工号）" value={draft.learner} onChange={(v) => set('learner', v)} placeholder="例如：张三 / G001" />
          <Field label="门店（名称或编号）" value={draft.store} onChange={(v) => set('store', v)} placeholder="待门店确认，勿编造" hint="本期不做登录，学员与门店由使用者本地填写，不上传、不编造门店信息。" />
        </Card>

        <Card title="对话引擎">
          <div className="radio-row">
            <label className="radio"><input type="radio" checked={draft.dataMode === 'local'} onChange={() => setDraft((d) => ({ ...d, dataMode: 'local' }))} /> 本地规则模拟（默认，无密钥也能演示）</label>
            <label className="radio"><input type="radio" checked={draft.dataMode === 'api'} onChange={() => setDraft((d) => ({ ...d, dataMode: 'api' }))} /> 接口模式（接大模型 / 自建后端代理）</label>
          </div>
          <Field label="BaseURL" value={draft.baseUrl} onChange={(v) => set('baseUrl', v)} placeholder="https://api.example.com/v1" hint="也可用构建环境变量 VITE_DATA_MODE=api、VITE_LLM_BASE_URL 设置；设置页优先。" />
          <Field label="模型名" value={draft.model} onChange={(v) => set('model', v)} placeholder="deepseek-chat / doubao / hunyuan …" />
          <Field label="API Key（只存本地）" type="password" value={draft.apiKey} onChange={(v) => set('apiKey', v)} placeholder="留空即可用本地模拟" hint="密钥只写入本浏览器 localStorage，绝不写进代码、配置或打包产物；接口不通时自动回退本地模拟回复。" />
        </Card>
      </div>

      <Card title="保存与数据">
        <div className="btn-row">
          <Button onClick={() => { updateSettings(draft); setSaved(true); }}>保存设置</Button>
          {saved && <Tag tone="green">已保存到本浏览器</Tag>}
          <Button variant="danger" onClick={() => setConfirm(true)}>清空全部本地数据</Button>
        </div>
        <div className="notice notice-amber">
          <b>数据说明：</b>手机 H5 训练成绩与电脑演示模式成绩都通过统一接口写入同一份共享数据；接口或云端暂不可达时后端自动降级到本地持久层并在恢复后回补，前端仍保留 localStorage 副本供导出 CSV 备份。密钥只存本浏览器，绝不写进代码或打包产物。详见《01_形态判断与补充决策书.md》与 README 第 12 节。
        </div>
        <ul className="bullet">
          <li>车型、价格、续航、电池、质保、上牌、门店等真实资料一律显示「待补充（以官方/门店为准）」，禁止编造。</li>
          <li>红线词典命中「最低价、绝对续航、终身质保、无需驾照、私下返现」等，报告标红并判不通关。</li>
          <li>二期入口：语音 ASR/TTS、数字人、登录与多门店权限、排行榜 —— 本期均未实现；统一后端接口与共享云数据已接入。</li>
        </ul>
      </Card>

      {confirm && (
        <Modal title="确认清空本地数据？" onClose={() => setConfirm(false)}>
          <p>将删除本浏览器内的训练成绩、知识库改动与最近报告，并恢复为随包种子数据（终版 7 人设 / 8 场景 / 10 压力测试 / 18 条示例 QA）。此操作不可撤销。</p>
          <div className="modal-foot">
            <Button variant="ghost" onClick={() => setConfirm(false)}>取消</Button>
            <Button variant="danger" onClick={() => { resetTables(); setDraft({ ...draft }); setConfirm(false); setSaved(false); }}>确认清空</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
