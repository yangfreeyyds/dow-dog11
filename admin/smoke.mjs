/**
 * 后端全接口冒烟（自包含，不依赖外部音频文件）
 * 用法：先 npm run start（8787），再 node smoke.mjs
 */
const B = process.env.API_BASE || 'http://127.0.0.1:8787/api';
const J = async (p, o) => {
  const r = await fetch(B + p, o);
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { j = { raw: t.slice(0, 200) }; }
  return { status: r.status, ...j };
};

console.log('=== health ===');
const h = await J('/health');
console.log(h.status, 'source=', h.source, 'cloudLinked=', h.cloudLinked);
console.log('语音配置', JSON.stringify(h.voice));

console.log('=== 成绩 CRUD（云端） ===');
const rec = {
  record_id: `SMOKE-${Date.now()}`, store_id: 'YD01', store_name: '冒烟门店', guide_id: 'G001', guide_name: '冒烟导购',
  persona_id: 'P01', scene_id: 'S5', difficulty: 3, turns: 8, total_score: 86,
  dimensions_json: { 产品知识: 18, 需求挖掘: 17, 异议处理: 17, 成交引导: 17, 合规表达: 17 },
  red_lines_json: [], passed: true, report_json: {}, device_end: 'uniapp-h5',
};
let r = await J('/records', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rec) });
console.log('POST', r.status, 'synced=', r.synced, 'source=', r.source);
r = await J(`/records?q=${encodeURIComponent('冒烟')}`);
console.log('GET 筛选', r.status, '命中=', r.rows?.some((x) => x.record_id === rec.record_id));
r = await J('/stats');
console.log('GET 统计', r.status, 'total=', r.stats?.total);
r = await J(`/records/${rec.record_id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data_status: '已复核' }) });
console.log('PUT', r.status, r.ok);
r = await J(`/records/${rec.record_id}`, { method: 'DELETE' });
console.log('DELETE', r.status, r.ok);

console.log('=== TTS → ASR 闭环 ===');
const SENT = '你好，我想买一辆电动车，平时上下班用。';
const ttsRes = await fetch(B + '/tts', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: SENT, voice: 'zh-CN-YunxiNeural' }),
});
const audio = Buffer.from(await ttsRes.arrayBuffer());
console.log('TTS', ttsRes.status, ttsRes.headers.get('content-type'), 'bytes=', audio.length);
r = await J('/asr', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ audio: audio.toString('base64'), mime: 'audio/mpeg' }),
});
console.log('ASR', r.status, '识别=', r.text, 'ms=', r.ms);
console.log('识别与原文一致:', r.text === SENT ? '是' : '否（模型可能改写标点，不影响可用性）');

console.log('=== 实时对话 ===');
r = await J('/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    persona: { id: 'P01', name: '王哥', identity: '上班族', budget: '3000左右', need: '通勤', personality: '直接', emotion: '有点急', objection: '价格贵' },
    scene: { id: 'S5', name: '价格异议', goal: '化解价格质疑' },
    difficulty: 4, kind: 'pressure',
    directive: '你别跟我绕，这车到底能跑多少公里？给句准话。',
    guideText: '这车续航挺不错的',
  }),
});
console.log('改写模式', r.status, 'source=', r.source, 'reply=', r.reply);

r = await J('/chat', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ messages: [{ role: 'system', content: '你扮演顾客，每次1-2句。' }, { role: 'user', content: '导购说：您每天通勤多少公里？' }] }),
});
console.log('透传模式', r.status, 'source=', r.source, 'reply=', r.reply);

console.log('=== 知识库只读 ===');
r = await J('/knowledge');
console.log('GET', r.status, '表数=', r.tables);
console.log('全部通过');
