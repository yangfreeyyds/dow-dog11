'use client';

import { useState } from 'react';
import { useApp } from '../store';
import { Card, PageHead, Tag, Button, Empty } from '../components/ui';
import { pushKnowledge, pullKnowledge } from '../storage/cloud';
import { rowsFromCSV, downloadText, toCSV } from '../storage/csv';
import { SCHEMA_RECORDS } from '../data/schema';

const SLOTS = [
  ['D01', '具体车型参数与续航', '官方参数表、合格证'],
  ['D02', '售价与优惠 / 分期 / 以旧换新估价', '门店当期政策、订单'],
  ['D03', '质保年限与条款', '保修卡、三包凭证'],
  ['D04', '当地上牌目录与驾照要求', '当地交管部门当期规定'],
  ['D05', '赠品清单与交付周期', '订单书面约定'],
  ['D06', '库存与调车规则', '门店实时库存、调车单'],
  ['D07', '售后流程与响应时限', '官方售后政策、工单'],
  ['D08', '店长 / 售后专员联系方式', '门店公示信息'],
];

const COMMON = [
  ['G01–G02', '新国标分类、机动车 / 非机动车区分', '政府网站', '联网待人工复核'],
  ['G03–G05', '驾照、上牌、载人一般规则', '政府网站', '地区差异大，须以当地规定为准'],
  ['G06–G08', '充电安全、停放改装、CCC 核验', '国家市场监管总局 / 消防科普', '联网待人工复核'],
  ['G09', '锂电池健康评估五步法', '工信部指引（转引）', '须回查原文'],
  ['G10', '购车与试驾通用流程', '通用行业惯例', '仅作框架，禁填具体价格'],
];

export default function StoreData() {
  const { tables, setTable, cloudInfo, refreshCloud, records, addRecord, navigate } = useApp();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const doPush = () => {
    setBusy(true); setMsg('');
    pushKnowledge(tables).then((r) => { setBusy(false); setMsg(r.message); });
  };
  const doPull = () => {
    setBusy(true); setMsg('');
    pullKnowledge().then((r) => {
      setBusy(false);
      if (!r.ok) { setMsg('拉取失败：' + (r.message || '')); return; }
      Object.keys(r.map).forEach((id) => setTable(id, r.map[id]));
      setMsg(`已从云端拉取 ${Object.keys(r.map).length} 张表`);
    });
  };

  const onImport = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = rowsFromCSV(String(reader.result || ''), SCHEMA_RECORDS);
        res.rows.forEach((r) => addRecord(r));
        setMsg(`已导入 ${res.rows.length} 条成绩（来自手机端导出的 CSV）${res.warnings.length ? '；提示：' + res.warnings.join('；') : ''}`);
      } catch (e) { setMsg('导入失败：' + (e instanceof Error ? e.message : String(e))); }
    };
    reader.readAsText(file, 'utf-8');
  };

  const doExport = () => downloadText('雅迪陪练_成绩_电脑端.csv', toCSV(records, SCHEMA_RECORDS));

  return (
    <>
      <PageHead title="门店资料与数据同步" desc="8 类门店资料位 · 通用常识复核 · 统一接口同步 · 成绩 CSV 导入导出" extra={<Tag tone="amber">原型，非雅迪官方系统</Tag>} />

      <div className="two-col">
        <Card title="共享云端状态" extra={<Button variant="ghost" onClick={refreshCloud}>重新检测</Button>}>
          <p className={cloudInfo.connected ? 'score-good' : 'score-bad'}>
            {cloudInfo.connected ? '● 已连通' : '● 未连通'}
          </p>
          <p className="hint">{cloudInfo.message}</p>
          <p className="hint">共享云应用 ID：wbapp_waJR5D091g1xJ5SpGVI46X（手机 H5 与电脑后台经同一套 /api 接口读写同一份数据）</p>
          <div className="btn-row">
            <Button variant="soft" disabled={busy} onClick={doPush}>推送 8 张表到共享数据层</Button>
            <Button variant="soft" disabled={busy} onClick={doPull}>从共享数据层拉取知识库</Button>
          </div>
          <p className="hint">推送后，手机 H5 启动会拉取并覆盖随包种子数据；拉取会把共享表写回本机。</p>
        </Card>

        <Card title="成绩互通">
          <p className="hint">当前成绩记录 {records.length} 条。接口连通时自动读取手机 H5 写入的记录；未连通时可导入手机端「我的 → 复制成绩 CSV」保存的文件。</p>
          <div className="btn-row">
            <label className="btn btn-ghost">
              导入成绩 CSV
              <input type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); }} />
            </label>
            <Button variant="ghost" onClick={doExport}>导出成绩 CSV</Button>
          </div>
          {msg && <p className="hint">{msg}</p>}
          <div className="divider" />
          <p className="hint">导购端演示模式（仅本地验收用）：</p>
          <div className="btn-row">
            <Button variant="soft" onClick={() => navigate('hall')}>打开陪练大厅</Button>
            <Button variant="soft" onClick={() => navigate('train')}>对话训练</Button>
            <Button variant="soft" onClick={() => navigate('report')}>评分报告</Button>
          </div>
        </Card>
      </div>

      <Card title="门店资料位（8 类 · 必须门店确认，禁止编造）">
        <div className="dt-scroll">
          <table className="simple-table">
            <thead><tr><th>编号</th><th>资料类别</th><th>权威依据</th><th>状态</th></tr></thead>
            <tbody>
              {SLOTS.map(([id, name, src]) => (
                <tr key={id}><td>{id}</td><td>{name}</td><td>{src}</td><td><Tag tone="amber">待补充（以官方/门店为准）</Tag></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">逐项填写入口：工作区根目录《门店待补充数据表.csv》（67 行，带确认人 / 确认日期 / 来源URL / 数据状态空列）；占位表见《门店资料位_8类占位.csv》。</p>
      </Card>

      <Card title="通用常识（可联网补全，但不得写成雅迪承诺）">
        <div className="dt-scroll">
          <table className="simple-table">
            <thead><tr><th>条目</th><th>内容</th><th>来源</th><th>状态</th></tr></thead>
            <tbody>
              {COMMON.map(([id, name, src, st]) => (
                <tr key={id}><td>{id}</td><td>{name}</td><td>{src}</td><td><Tag tone="gray">{st}</Tag></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">完整 10 条（含来源 URL、检索日期、适用地区）见《通用常识_联网待复核.csv》。其中 25km/h、55kg、48V、400W 等是国家标准数值，<b>不是雅迪车型参数</b>；全部标「联网待人工复核」，<b>不可作对客标准答案</b>。</p>
      </Card>

      <Card title="评分规则补块">
        <p className="hint">终版评分标准.csv 缺的「通关规则 / 重练规则 / 合规红线」三类已补齐，见《评分标准_补块_待门店确认.csv》；口径裁决见《01_形态判断与补充决策书.md》第一节。</p>
        {SLOTS.length === 0 && <Empty text="无数据" />}
      </Card>
    </>
  );
}
