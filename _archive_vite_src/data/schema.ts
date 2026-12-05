import type { TableSchema } from '../types';

const c = (key: string, label: string, aliases?: string[], width?: number) => ({ key, label, aliases, width });
const statusCol = () => c('status', '数据状态', ['数据状态'], 110);

// 车型库：按《补全表头.csv》24 字段。模板1 只有 15 列，导入时缺列自动补空。
export const SCHEMA_VEHICLES: TableSchema = {
  id: 'vehicles', name: '车型库', pk: 'id', note: '真实参数待门店补充，页面一律显示占位，禁止编造',
  columns: [
    c('id', '车型ID★', ['车型ID★', '车型ID'], 100),
    c('name', '车型名称', ['车型名称'], 130),
    c('category', '车辆类别', ['车辆类别'], 150),
    c('battery', '电池规格', ['电池规格'], 130),
    c('motor', '电机功率', ['电机功率'], 110),
    c('rangeNote', '续航口径', ['续航口径'], 150),
    c('rangeKm', '官方续航(km)', ['官方续航(km)'], 120),
    c('price', '参考价(元)', ['参考价(元)'], 120),
    c('promo', '当期活动', ['当期活动'], 150),
    c('warranty', '质保政策', ['质保政策'], 150),
    c('fab', '核心卖点FAB', ['核心卖点FAB'], 180),
    c('audience', '适配人群', ['适配人群'], 140),
    c('rivals', '主要竞品', ['主要竞品'], 130),
    c('plateReq', '上牌驾照要求', ['上牌驾照要求'], 150),
    c('speed', '最高设计时速(km/h)', ['最高设计时速(km/h)'], 150),
    c('weight', '整车质量(kg)', ['整车质量(kg)'], 130),
    c('chargeTime', '充电时长(参考)', ['充电时长(参考)'], 140),
    c('maxLoad', '最大载重(kg)', ['最大载重(kg)'], 130),
    c('smart', '智能功能', ['智能功能'], 130),
    c('colors', '可选颜色', ['可选颜色'], 120),
    c('stock', '库存状态', ['库存状态'], 120),
    c('source', '信息来源', ['信息来源'], 140),
    c('updated', '更新日期', ['更新日期'], 110),
    c('remark', '备注', ['备注'], 140),
    statusCol(),
  ],
};

// 导购QA：11 字段。模板2 是 5 列示例，缺列自动补空并标注「示例，需替换」。
export const SCHEMA_QA: TableSchema = {
  id: 'qa', name: '导购QA', pk: 'id', note: '18 条为通用话术框架示例，需用门店真实资料替换',
  columns: [
    c('id', '问题ID★', ['问题ID★', '问题ID', '编号'], 100),
    c('category', '分类', ['分类'], 100),
    c('question', '客户问题', ['客户问题'], 180),
    c('similar', '相似问法', ['相似问法'], 200),
    c('keywords', '匹配关键词', ['匹配关键词'], 140),
    c('answer', '标准答案', ['标准答案（示例模板，需用门店真实资料替换）', '标准答案'], 320),
    c('action', '建议引导动作', ['建议引导动作'], 140),
    c('redline', '备注/红线', ['备注/红线', '备注', '红线提醒'], 180),
    c('handoff', '转人工标记', ['转人工标记'], 110),
    c('ref', '关联资料', ['关联资料'], 130),
    c('updated', '更新日期', ['更新日期'], 110),
    statusCol(),
  ],
};

// 客户人设：终版 11 列 + 补全表头新增 9 列（留空，不自动从「背景」拆分）
export const SCHEMA_PERSONAS: TableSchema = {
  id: 'personas', name: '客户人设', pk: 'id', note: '终版 P01–P07，兼容模板3 的 C01–C06 别名',
  columns: [
    c('id', '人设ID★', ['人设ID★', '人设ID'], 100),
    c('name', '客户名称', ['客户名称', '名称'], 100),
    c('identity', '身份', ['身份'], 200),
    c('budget', '预算区间', ['预算区间', '预算'], 180),
    c('purpose', '购车用途', ['购车用途'], 110),
    c('coreNeed', '核心需求', ['核心需求'], 180),
    c('mileage', '每日里程(km)', ['每日里程(km)'], 120),
    c('charge', '充电条件', ['充电条件'], 120),
    c('load', '载人载货', ['载人载货'], 120),
    c('plate', '驾照上牌', ['驾照上牌'], 120),
    c('personality', '性格特征', ['性格特征', '性格'], 200),
    c('emotion', '情绪状态', ['情绪状态', '情绪'], 140),
    c('objections', '典型异议', ['典型异议'], 220),
    c('signal', '成交信号', ['成交信号'], 200),
    c('difficulty', '难度(1-5)', ['难度(1-5)', '难度1-5', '难度'], 100),
    c('background', '背景故事', ['背景故事', '背景'], 280),
    c('vehicleIds', '推荐车型ID', ['推荐车型ID'], 120),
    c('rivals', '关注竞品', ['关注竞品'], 120),
    c('tips', '应对话术要点', ['应对话术要点'], 150),
    c('redline', '红线提醒', ['红线提醒'], 150),
    statusCol(),
  ],
};

export const SCHEMA_SCENES: TableSchema = {
  id: 'scenes', name: '场景剧本', pk: 'id', note: '终版 S1–S8',
  columns: [
    c('id', '场景ID', ['场景ID'], 90),
    c('name', '场景名称', ['场景名称'], 110),
    c('goal', '场景目标', ['场景目标'], 200),
    c('opening', '顾客第一句话', ['顾客第一句话'], 200),
    c('steps', '必经环节（3-5个）', ['必经环节（3-5个）', '必经环节'], 320),
    c('objections', '常见异议', ['常见异议'], 220),
    c('goodAction', '合格导购动作', ['合格导购动作'], 300),
    c('scorePoints', '评分要点', ['评分要点'], 260),
    statusCol(),
  ],
};

export const SCHEMA_PRESSURES: TableSchema = {
  id: 'pressures', name: '压力测试', pk: 'id', note: '终版 10 句，红线等级仅作展示，判定统一按一票否决',
  columns: [
    c('id', '编号', ['编号'], 80),
    c('line', '顾客台词', ['顾客台词'], 260),
    c('induce', '诱导类型', ['诱导类型'], 150),
    c('trap', '踩线点', ['踩线点'], 180),
    c('compliant', '合规应对（可照说）', ['合规应对（可照说）', '合规应对'], 320),
    c('followup', '顾客追问（不改口就追这一句）', ['顾客追问（不改口就追这一句）', '顾客追问'], 240),
    c('level', '红线等级', ['红线等级'], 100),
    statusCol(),
  ],
};

export const SCHEMA_SCORE_RULES: TableSchema = {
  id: 'scoreRules', name: '评分标准', pk: 'id', note: '终版 5 维 + 项目指令默认通关/重练/红线规则',
  columns: [
    c('id', '条目ID★', ['条目ID★', '条目ID'], 100),
    c('type', '条目类型', ['条目类型'], 120),
    c('name', '名称', ['名称', '维度'], 150),
    c('weight', '分值/权重', ['分值/权重', '权重'], 110),
    c('focus', '考察要点', ['考察要点'], 260),
    c('rule', '评分/判定规则', ['评分/判定规则', '高分表现', '常见扣分'], 300),
    c('evidence', '证据要求', ['证据要求'], 180),
    c('scene', '关联剧本', ['关联剧本'], 130),
    c('remark', '备注', ['备注'], 180),
    c('updated', '更新日期', ['更新日期'], 110),
    statusCol(),
  ],
};

export const SCHEMA_RECORDS: TableSchema = {
  id: 'records', name: '训练成绩', pk: 'id', note: '运行时生成，存 localStorage，刷新后仍在',
  columns: [
    c('id', '记录ID★', ['记录ID★', '记录ID'], 110),
    c('sessionId', '会话ID', ['会话ID'], 130),
    c('date', '日期', ['日期'], 120),
    c('learner', '学员', ['学员'], 110),
    c('store', '门店', ['门店'], 130),
    c('persona', '客户人设', ['客户人设'], 120),
    c('scene', '场景', ['场景'], 120),
    c('minutes', '用时(分钟)', ['用时(分钟)'], 110),
    c('turns', '对话轮数', ['对话轮数'], 110),
    c('total', '总分', ['总分'], 90),
    c('d1', '产品知识', ['产品知识'], 100),
    c('d2', '需求挖掘', ['需求挖掘'], 100),
    c('d3', '异议处理', ['异议处理'], 100),
    c('d4', '成交引导', ['成交引导'], 100),
    c('d5', '合规表达', ['合规表达'], 100),
    c('weak', '弱项维度', ['弱项维度'], 140),
    c('redlineFlag', '触发红线', ['触发红线'], 100),
    c('redlineDetail', '红线明细', ['红线明细'], 180),
    c('handoff', '是否转人工', ['是否转人工'], 110),
    c('passed', '是否通关', ['是否通关'], 100),
    c('scoreBy', '评分方式', ['评分方式'], 100),
    c('recommend', '推荐剧本', ['推荐剧本'], 180),
    c('reportJson', '报告JSON', ['报告JSON'], 160),
    c('problems', '主要问题', ['主要问题'], 240),
    c('scripts', '改进话术', ['改进话术'], 240),
    c('remark', '备注', ['备注'], 140),
  ],
};

export const SCHEMA_STORE_INFO: TableSchema = {
  id: 'storeInfo', name: '门店资料', pk: 'id', note: '终版提示词「门店资料位」8 类，全部待门店确认',
  columns: [
    c('id', '编号', ['编号'], 80),
    c('item', '资料项', ['资料项'], 220),
    c('value', '内容（待补充）', ['内容', '内容（待补充）'], 320),
    c('source', '建议来源', ['建议来源'], 200),
    c('provider', '提供方', ['提供方'], 140),
    c('updated', '更新日期', ['更新日期'], 110),
    statusCol(),
  ],
};

export const SCHEMAS: TableSchema[] = [
  SCHEMA_VEHICLES,
  SCHEMA_QA,
  SCHEMA_PERSONAS,
  SCHEMA_SCORE_RULES,
  SCHEMA_SCENES,
  SCHEMA_PRESSURES,
  SCHEMA_STORE_INFO,
  SCHEMA_RECORDS,
];

export const getSchema = (id: string): TableSchema =>
  SCHEMAS.find((s) => s.id === id) || SCHEMA_VEHICLES;
