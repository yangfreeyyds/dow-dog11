import fs from 'node:fs';

const B = 'http://127.0.0.1:8787/api';
const J = async (p, o) => {
  const r = await fetch(B + p, o);
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
  return { status: r.status, ...j };
};

console.log('=== health ===');
const h = await J('/health');
console.log(h.status, 'source=', h.source, 'cloudLinked=', h.cloudLinked, 'voice=', JSON.stringify(h.voice));

console.log('=== 成绩 CRUD ===');
const rec = {
  record_id: 'SMOKE-NEXT-1', store_id: 'YD01', store_name: '校验门店', guide_id: 'G001', guide_name: '校验导购',
  persona_id: 'P01', scene_id: 'S5', difficulty: 3, turns: 8, total_score: 86,
  dimensions_json: { 产品知识: 18, 需求挖掘: 17, 异议处理: 17, 成交引导: 17, 合规表达: 17 },
  red_lines_json: [], passed: true, report_json: {}, device_end: 'uniapp-h5',
};
let r = await J('/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) });
console.log('POST', r.status, 'synced=', r.synced, 'source=', r.source);
r = await J('/records?limit=20');
console.log('GET 列表', r.status, '条数=', r.rows?.length, '含测试=', r.rows?.some((x) => x.record_id === 'SMOKE-NEXT-1'));
r = await J('/records?q=%E6%A0%A1%E9%AA%8C');
console.log('GET 筛选', r.status, '命中=', r.rows?.some((x) => x.record_id === 'SMOKE-NEXT-1'));
r = await J('/stats');
console.log('GET 统计', r.status, 'total=', r.stats?.total, 'avg=', r.stats?.avg);
r = await J('/records/SMOKE-NEXT-1', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data_status: '已复核' }) });
console.log('PUT', r.status, r.ok);

console.log('=== 知识库 ===');
r = await J('/knowledge/SMOKE_T', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows: [{ id: 'X1' }] }) });
console.log('PUT 表', r.status, 'rows=', r.rows);
r = await J('/knowledge');
console.log('GET 全部', r.status, '表数=', r.tables, '含测试表=', !!r.map?.SMOKE_T);
r = await J('/knowledge/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tables: { qa: [{ question: 'q', answer: 'a' }] } }) });
console.log('POST bulk', r.status, 'tables=', r.tables);

console.log('=== ASR ===');
const wav = fs.readFileSync('../.probe/sine.wav').toString('base64');
r = await J('/asr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: wav, mime: 'audio/wav' }) });
console.log('POST asr', r.status, 'text=', r.text, 'ms=', r.ms, r.message || '');

const mp3 = fs.readFileSync('../.probe/tts.mp3').toString('base64');
r = await J('/asr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: mp3, mime: 'audio/mp3' }) });
console.log('POST asr(mp3)', r.status, 'text=', r.text);

console.log('=== TTS ===');
const ttsRes = await fetch(B + '/tts', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: '这车续航到底多少公里？你别跟我打马虎眼。', voice: 'zh-CN-YunxiNeural' }),
});
const buf = Buffer.from(await ttsRes.arrayBuffer());
console.log('POST tts', ttsRes.status, ttsRes.headers.get('content-type'), 'bytes=', buf.length);
fs.writeFileSync('../.probe/next_tts.mp3', buf);
const voices = await J('/tts');
console.log('GET 音色', voices.status, '数量=', voices.voices?.length);

console.log('=== 实时对话（改写模式）===');
r = await J('/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    persona: { id: 'P01', name: '王哥', identity: '上班族', budget: '3000左右', need: '通勤', personality: '直接', emotion: '有点急', objection: '价格贵' },
    scene: { id: 'S5', name: '价格异议', goal: '化解价格质疑' },
    difficulty: 4, kind: 'pressure',
    directive: '你别跟我绕，这车到底能跑多少公里？给句准话。',
    guideText: '这车续航挺不错的',
    history: [{ role: 'customer', text: '我每天来回二十公里。' }, { role: 'guide', text: '这车续航挺不错的' }],
  }),
});
console.log('POST chat(改写)', r.status, 'source=', r.source, 'reply=', r.reply, 'ms=', r.ms);

r = await J('/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'system', content: '你扮演顾客，每次1-2句。' }, { role: 'user', content: '导购说：您每天通勤多少公里？' }] }),
});
console.log('POST chat(透传)', r.status, 'source=', r.source, 'reply=', r.reply);

console.log('=== 清理 ===');
r = await J('/records/SMOKE-NEXT-1', { method: 'DELETE' });
console.log('DELETE 记录', r.status, r.ok);
r = await J('/records?limit=5');
console.log('删除后', r.rows?.some((x) => x.record_id === 'SMOKE-NEXT-1') ? '仍存在(异常)' : '已清除');
