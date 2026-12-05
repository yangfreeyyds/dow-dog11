'use client';

import { useState } from 'react';
import { SCHEMAS } from '../data/schema';
import { useApp } from '../store';
import { Card, PageHead, Tag } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { RagPanel } from '../components/RagPanel';
import { DocQaPanel } from '../components/DocQaPanel';

export default function Knowledge() {
  const { tables, setTable } = useApp();
  const [tab, setTab] = useState('vehicles');
  const schema = SCHEMAS.find((s) => s.id === tab) || SCHEMAS[0];
  const rows = tables[schema.id] || [];

  return (
    <>
      <PageHead title="知识库管理" desc="CSV 导入 / 导出 · 搜索 · 增删改 · 导入后对话模拟可立即检索到新数据" extra={<Tag tone="amber">真实资料待门店补充</Tag>} />
      <RagPanel />
      <DocQaPanel />
      <div className="tab-bar">
        {SCHEMAS.map((s) => (
          <button key={s.id} className={`tab ${tab === s.id ? 'active' : ''}`} onClick={() => setTab(s.id)}>
            {s.name}<span className="tab-count">{tables[s.id]?.length || 0}</span>
          </button>
        ))}
      </div>
      <Card title={`${schema.name}（${rows.length} 行）`} extra={<span className="muted">支持 UTF-8-SIG CSV，容忍缺列 / 空文件 / 相似问法分号分隔</span>}>
        <DataTable schema={schema} rows={rows} onChange={(next) => setTable(schema.id, next)} />
      </Card>
      <Card title="导入说明">
        <ul className="bullet">
          <li>重复内容按优先级取最高版：人设/剧本/开场白/压力测试用终版文件，评分结构与字段用《补全表头.csv》。</li>
          <li>列名不一致会自动做字段别名映射；未识别的列会保留为附加字段，不丢数据。</li>
          <li>车型库、导购QA 目前是空表与示例话术框架，<b>不是真实雅迪数据</b>；正式使用前需门店逐项确认。</li>
          <li>所有改动保存在当前浏览器 localStorage，刷新后仍在；换浏览器请用「导出 CSV」迁移。</li>
        </ul>
      </Card>
    </>
  );
}
