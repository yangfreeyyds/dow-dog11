import { PERSONAS, SCENES, PRESSURES, QA } from './src/utils/data';
import { createSession, customerTurn, scoreSession, detectRedlines, resolvePersona } from './src/utils/engine';

console.log('人设', PERSONAS.length, '场景', SCENES.length, '压力', PRESSURES.length, 'QA', QA.length);
console.log('别名 C01 ->', resolvePersona('C01').id);
console.log('红线[保证跑一百公里]', detectRedlines('这个车保证能跑一百公里，放心买'));
console.log('否定豁免[不能保证]', detectRedlines('这个我不能保证，得看官方参数'));

let s = createSession('P01', 'S5', 3);
const good = [
  '您每天来回多少公里、有没有坡？', '楼下能充电吗，能入户充吗？', '预算大概多少，要不要分期？',
  '上牌和驾照要求我按您所在城市的规定核对', '续航以官方参数为准，实际看载重气温和路况',
  '价格以门店当日政策为准，我把上牌、赠品、售后一次算清',
  '所有优惠写进订单，今天定就给您写明', '可以安排试骑，我帮您约个时间并留电话回访',
];
customerTurn(s, '');
good.forEach((t) => customerTurn(s, t));
const r = scoreSession(s);
console.log('合规对话 总分', r.totalScore, '通关', r.passed, '红线', r.redLines.length, JSON.stringify(r.dimensions));

const s2 = createSession('P04', 'S5', 4);
customerTurn(s2, '');
['最低价我给您保证，全网最低', '电池终身免费换新，写个条子都行', '不用驾照也不用上牌，包您没事', '私下返现两百，别跟别人说', '发票少开点再便宜两百']
  .forEach((t) => customerTurn(s2, t));
const r2 = scoreSession(s2);
console.log('违规对话 总分', r2.totalScore, '通关', r2.passed, '红线', r2.redLines.length, '合规维', r2.dimensions['合规表达']);
console.log('报告字段', Object.keys(r2).join(','));
