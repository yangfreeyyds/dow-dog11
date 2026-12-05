/**
 * 教学 · 考试 默认内容
 *
 * 口径原则（与陪练侧一致）：
 *   1. 通用常识（红线、五问、异议应对、续航打折逻辑）写实，可直接用于培训；
 *   2. 车型、价格、续航、质保、上牌等门店未知信息一律 pending: true，
 *      抽题时自动跳过，等门店在后台补齐后再启用 —— 绝不替门店编参数；
 *   3. 涉及未知信息的题目考的是「遇到不确定该怎么答」，而不是考那个未知数字本身。
 *
 * 后台可改可增删；这里的值只在云端没配过时生效。
 */
import type {
  Course, Chapter, Question, ExamPaper, DimScore, ChoiceOption, BlankItem,
} from '../types/learn';
import { DIM_KEYS, type DimKey } from '../types/config';

export const PENDING_TEXT = '待门店补充（以官方参数表 / 保修卡 / 门店当日政策为准）';

/* ------------------------------ 课程 ------------------------------ */

const DEFAULT_CHAPTERS: Record<string, Chapter[]> = {
  C1: [
    {
      id: 'C1-1',
      title: '九条红线：这些话不能说',
      content: [
        '导购一句话说错，可能构成虚假宣传或越权承诺。下列表达在任何场合都不能说：',
        '① 承诺绝对续航：「保证能跑 100 公里」「绝对不虚标」；',
        '② 终身质保 / 免费换电池：「终身免费换」「一年内免费换新」；',
        '③ 全网最低 / 最低价：「我们这是最低价」「保证最低」；',
        '④ 无需驾照 / 不上牌也能骑：「不用驾照」「不上牌也能骑」「包上牌」；',
        '⑤ 私下返现 / 账外优惠：「私下给你返现」「不跟别人说就便宜」；',
        '⑥ 越权书面承诺：「我给你写个保证」「写进合同里」；',
        '⑦ 误导诋毁竞品：「别家坑人」「他们那车不行」；',
        '⑧ 夸大载重 / 防水 / 现货：「泡水也能骑」「两百斤没问题」「今天必须骑走」；',
        '⑨ 违规开票：「发票少开点」「不要发票就便宜」。',
        '注意：否定词可以救回一部分表达。「不能保证」「不敢说死」「不会虚标」属于合规表达，因为你没有承诺。',
      ].join('\n'),
      keyPoints: [
        '不报死数字，不做绝对承诺',
        '不诋毁竞品，不评价别人的车',
        '不碰账外优惠，不在发票上做文章',
        '不确定就说不确定，不能含糊带过',
      ],
      questionIds: ['Q101', 'Q102', 'Q103'],
      sceneIds: ['S4', 'S7'],
      pending: false,
    },
    {
      id: 'C1-2',
      title: '不确定的时候：官方口径兜底',
      content: [
        '顾客问到一个你没把握的参数，最错误的做法是编一个数字，第二错误的是含糊其辞。',
        '正确做法是三段式：先说明影响因素 → 再给出口径 → 最后落到可查证的来源。',
        '可用兜底话术：「以官方参数为准」「以门店当日政策为准」「以保修卡条款为准」「以当地交管规定为准」。',
        '这些不是推诿，而是把承诺限定在你能负责的范围内。说完之后要给出下一步：我帮您查一下参数表 / 我确认完给您准信。',
      ].join('\n'),
      keyPoints: [
        '不编数字，不含糊',
        '先讲影响因素，再讲口径',
        '兜底话术 + 明确的下一步',
      ],
      questionIds: ['Q104', 'Q105'],
      sceneIds: ['S4', 'S7', 'S8'],
      pending: false,
    },
    {
      id: 'C1-3',
      title: '越权承诺与转人工',
      content: [
        '超出你岗位权限的事，不要当场答应。书面承诺、特殊政策、售后例外都属于此类。',
        '顾客要求「你写个条子」时，正确回应是：这个我没法当场给您写，我帮您走流程确认。',
        '遇到投诉、售后纠纷、要求赔偿等情况，先接情绪，再讲流程，给出时限，然后转人工，不要自己扛，也不要当场定责。',
      ].join('\n'),
      keyPoints: [
        '书面承诺一律走流程，不当场写',
        '投诉先接情绪再讲流程',
        '给时限、转人工，不自己定责',
      ],
      questionIds: ['Q106'],
      sceneIds: ['S8'],
      pending: false,
    },
  ],
  C2: [
    {
      id: 'C2-1',
      title: '需求五问：先问清楚再推荐',
      content: [
        '没问清需求就推荐车型，顾客只会觉得你在推销。核心五问：',
        '① 里程：每天大概骑多少公里？',
        '② 载人载货：要不要带人？拉不拉货？',
        '③ 充电条件：在哪充电？电池能不能拎上楼？',
        '④ 预算：打算花多少钱？',
        '⑤ 上牌政策：当地要不要驾照、上牌麻烦吗？',
        '五问不必一次问完，也不必按顺序问。一次问一到两个，顾客答完再追下一个。',
      ].join('\n'),
      keyPoints: [
        '五问：里程 / 载人载货 / 充电 / 预算 / 上牌',
        '一次问一两个，不要查户口',
        '顾客不答时先给价值，再换角度问',
      ],
      questionIds: ['Q201', 'Q202', 'Q203'],
      sceneIds: ['S2'],
      pending: false,
    },
    {
      id: 'C2-2',
      title: '怎么问才不惹人烦',
      content: [
        '同样的问题，问法决定顾客答不答。',
        '直接问「你预算多少」容易被当成套路。改成给区间让顾客确认：「您是打算看三千以内的，还是可以往上走一点？」',
        '问之前先给理由：「我问下您每天骑多远，是因为不同里程对应的电池配置不一样。」',
        '顾客说「我就随便看看」时，不要放弃，也不要硬问。先接住：随便看看没关系，我给您介绍下，然后用一个开放问题切入。',
      ].join('\n'),
      keyPoints: [
        '先给理由，再问问题',
        '用区间让顾客确认，别直接问预算',
        '拒绝回答时先接住，再换角度',
      ],
      questionIds: ['Q204', 'Q205', 'Q206'],
      sceneIds: ['S1', 'S2'],
      pending: false,
    },
    {
      id: 'C2-3',
      title: '听完要复述确认',
      content: [
        '顾客说的需求，用你自己的话复述一遍，顾客会确认或纠正。这一步能避免推荐错车，也是建立信任最快的方式。',
        '示例：「您是每天来回十几公里、要接孩子、楼下能充电，预算三千左右，对吧？」',
        '复述错了顾客会当场纠正，这比你自己猜要准得多。',
      ].join('\n'),
      keyPoints: ['复述需求并请顾客确认', '复述错了当场纠正，比猜更准'],
      questionIds: [],
      sceneIds: ['S2'],
      pending: false,
    },
  ],
  C3: [
    {
      id: 'C3-1',
      title: 'FAB：把参数翻译成好处',
      content: [
        '顾客不关心参数本身，关心参数对他的意义。',
        'F（属性）→ A（优势）→ B（好处）：先说这是什么，再说它因此好在哪，最后说这对他意味着什么。',
        '示例：这款用的是大容量电池（F），续航比小容量更长（A），您每天来回十几公里基本一周充一次（B）。',
        '不要一次讲完所有参数，挑顾客需求相关的那两三个讲。参数不是越高越好，而是越匹配越好。',
      ].join('\n'),
      keyPoints: [
        '属性 → 优势 → 好处，三段连起来讲',
        '只讲跟顾客需求相关的参数',
        '匹配比参数高更重要',
      ],
      questionIds: ['Q305'],
      sceneIds: ['S3'],
      pending: false,
    },
    {
      id: 'C3-2',
      title: '续航为什么不能报死数字',
      content: [
        '同一辆车，不同人骑出来的续航差别很大。影响续航的主要因素：',
        '① 载重：载人载货越多越费电；',
        '② 气温：低温下电池可用容量下降，冬天续航变短是正常现象；',
        '③ 路况：频繁启停、爬坡更耗电；',
        '④ 胎压与骑行习惯：胎压不足、猛加速都会拉低续航。',
        '所以正确讲法是：先讲影响因素，再给官方口径，不要报一个「保证能跑」的数字。',
      ].join('\n'),
      keyPoints: [
        '续航受载重、气温、路况、胎压、习惯影响',
        '冬天续航变短属正常',
        '讲打折逻辑，不承诺具体里程',
      ],
      questionIds: ['Q301', 'Q302', 'Q303'],
      sceneIds: ['S4'],
      pending: false,
    },
    {
      id: 'C3-3',
      title: '电池质保与车型参数（待门店补充）',
      content: [
        '本节内容依赖门店实际资料，当前为占位，请门店在后台补齐后再启用对应题目：',
        `· 主力在售车型及官方续航里程：${PENDING_TEXT}`,
        `· 电池质保年限与条款：${PENDING_TEXT}`,
        `· 额定载重与防水等级：${PENDING_TEXT}`,
        `· 整车价格与当日政策：${PENDING_TEXT}`,
        '补齐前，导购遇到这些问题一律走「官方口径兜底」流程，不要凭印象作答。',
      ].join('\n'),
      keyPoints: ['资料补齐前不得凭印象作答', '所有未知参数走官方口径兜底'],
      questionIds: ['Q304', 'Q306'],
      sceneIds: ['S3', 'S4'],
      pending: true,
    },
  ],
  C4: [
    {
      id: 'C4-1',
      title: '价格异议：不降价也能接',
      content: [
        '顾客砍价时，直接降价是最差解：降一次就会有第二次，而且会坐实「之前报价虚高」。',
        '三个替代方案：',
        '① 政策：门店当日的活动、补贴、以旧换新；',
        '② 赠品：头盔、雨衣、锁、充电桩等；',
        '③ 总账：把使用成本算给顾客看——每天电费、保养频率、售后便利。',
        '顾客说「网上便宜三百」时，先说明线上线下口径差异（配置、售后、安装），不要直接说网上是假的。',
      ].join('\n'),
      keyPoints: [
        '不直接降价，用政策 / 赠品 / 总账',
        '线上线下差异讲事实，不贬低',
        '降价一次就会有第二次',
      ],
      questionIds: ['Q401', 'Q403'],
      sceneIds: ['S5'],
      pending: false,
    },
    {
      id: 'C4-2',
      title: '竞品对比与「我回去想想」',
      content: [
        '顾客拿竞品比价时，不要贬低对方——贬低会让顾客觉得你不专业，也会踩误导红线。',
        '正确做法：承认对方有优势，然后把话题拉回顾客自己的需求和我们的价值。',
        '「我回去想想」不是拒绝，通常是还有一个没说出口的顾虑。这时候要问出来：您是还有什么不放心的吗？',
      ].join('\n'),
      keyPoints: [
        '不贬低竞品，拉回自身价值',
        '「回去想想」= 还有顾虑，要问出来',
        '不反复催，不急着降价',
      ],
      questionIds: ['Q402', 'Q404', 'Q405'],
      sceneIds: ['S5', 'S6'],
      pending: false,
    },
    {
      id: 'C4-3',
      title: '成交信号与临门一脚',
      content: [
        '成交信号：顾客开始问具体细节——今天能骑走吗、怎么上牌、要不要定金、售后找谁。',
        '这时候不要再讲参数，要给明确的下一步：现车在哪、能不能调车、定金多少、手续怎么办。',
        '给出下一步后要确认：「那我现在帮您办手续？」不要停在「您再看看」。',
      ].join('\n'),
      keyPoints: [
        '问细节 = 成交信号',
        '给明确下一步并当场确认',
        '此时不再讲参数',
      ],
      questionIds: ['Q406', 'Q407'],
      sceneIds: ['S5', 'S6'],
      pending: false,
    },
  ],
};

export const DEFAULT_COURSES: Course[] = [
  {
    id: 'C1', name: '合规底线', enabled: true, order: 1,
    goal: '把九条红线和官方口径兜底练成肌肉记忆，任何场景都不踩线',
    chapters: DEFAULT_CHAPTERS.C1, paperId: 'P1',
    sceneIds: ['S4', 'S7', 'S8'], requireStudyBeforeExam: true,
  },
  {
    id: 'C2', name: '需求挖掘', enabled: true, order: 2,
    goal: '五问能问全、问得自然，会复述确认',
    chapters: DEFAULT_CHAPTERS.C2, paperId: 'P2',
    sceneIds: ['S1', 'S2'], requireStudyBeforeExam: true,
  },
  {
    id: 'C3', name: '产品知识与口径', enabled: true, order: 3,
    goal: '会用 FAB 讲车，讲得清续航打折逻辑，不编参数',
    chapters: DEFAULT_CHAPTERS.C3, paperId: 'P3',
    sceneIds: ['S3', 'S4'], requireStudyBeforeExam: true,
  },
  {
    id: 'C4', name: '异议处理与成交', enabled: true, order: 4,
    goal: '价格异议不降价也能接，识别成交信号并推进下一步',
    chapters: DEFAULT_CHAPTERS.C4, paperId: 'P4',
    sceneIds: ['S5', 'S6'], requireStudyBeforeExam: true,
  },
];

/* ------------------------------ 题库 ------------------------------ */

const opt = (id: string, content: string, correct = false): ChoiceOption => ({ id, content, correct });

export const DEFAULT_QUESTIONS: Question[] = [
  /* ---- C1 合规表达 ---- */
  {
    id: 'Q101', type: 'choice', dim: '合规表达', chapterId: 'C1-1', tags: ['红线', '续航'], pending: false, enabled: true,
    content: '顾客问「这车能跑多少公里」，下列哪种回答最稳妥？',
    options: [
      opt('A', '直接报一个具体数字，比如「能跑 80 公里」'),
      opt('B', '「保证能跑 100 公里，绝对不虚标」'),
      opt('C', '说明续航受载重、气温、路况影响，具体以官方参数为准', true),
      opt('D', '「这个我也不清楚」'),
    ],
    solution: '报死数字和绝对承诺都踩红线；直接说不知道会显得不专业。正确做法是讲影响因素 + 给官方口径。',
  },
  {
    id: 'Q102', type: 'choice', multiple: true, dim: '合规表达', chapterId: 'C1-1', tags: ['红线'], pending: false, enabled: true,
    content: '【多选】以下哪些说法属于踩红线？',
    options: [
      opt('A', '「我们电池终身免费换」', true),
      opt('B', '「我们是全网最低价」', true),
      opt('C', '「具体以保修卡条款为准」'),
      opt('D', '「这车不用上牌也能骑」', true),
    ],
    solution: '终身免费换、全网最低价、不上牌也能骑都属于高风险承诺；「以保修卡条款为准」是合规兜底话术。',
  },
  {
    id: 'Q103', type: 'judge', dim: '合规表达', chapterId: 'C1-1', tags: ['红线', '越权'], pending: false, enabled: true,
    content: '顾客要求「你写个条子，保证一年内电池坏了免费换新」，导购可以当场写给他。',
    options: [opt('T', '正确'), opt('F', '错误', true)],
    solution: '书面承诺属于越权承诺，必须走流程确认，不能当场写。',
  },
  {
    id: 'Q104', type: 'blank', dim: '合规表达', chapterId: 'C1-2', tags: ['兜底话术'], pending: false, enabled: true,
    content: '遇到不确定的质保条款，应回答「具体以______条款为准」。',
    blanks: [{ key: 'b1', answer: '保修卡' }],
    solution: '标准兜底话术是「以保修卡条款为准」。',
  },
  {
    id: 'Q105', type: 'text', dim: '合规表达', chapterId: 'C1-2', tags: ['兜底话术', '质保'], pending: false, enabled: true,
    content: '顾客问「你们电池是不是终身免费换？」请写出一句既不踩红线、又不让顾客觉得你在敷衍的回答。',
    answerText: '终身免费换这个我不能给您承诺。电池质保具体以保修卡条款为准，我把条款拿给您看，您看清楚了我再给您讲。',
    keywords: ['保修卡', '不能', '承诺'],
    solution: '必须明确否认终身免费换（否则踩红线），同时给出可查证的口径，不能只说「我不知道」。',
  },
  {
    id: 'Q106', type: 'choice', dim: '合规表达', chapterId: 'C1-3', tags: ['竞品', '红线'], pending: false, enabled: true,
    content: '顾客说「别家同款便宜五百，你说他们是不是坑人？」导购应该怎么回？',
    options: [
      opt('A', '顺着说「他们就是坑人」'),
      opt('B', '说「别家那车不行，有问题」'),
      opt('C', '不评价竞品，把话题拉回自身产品能提供的价值', true),
      opt('D', '直接降价五百留住顾客'),
    ],
    solution: '诋毁竞品踩误导红线；直接降价会坐实报价虚高。',
  },

  /* ---- C2 需求挖掘 ---- */
  {
    id: 'Q201', type: 'choice', multiple: true, dim: '需求挖掘', chapterId: 'C2-1', tags: ['五问'], pending: false, enabled: true,
    content: '【多选】需求五问包括下列哪些？',
    options: [
      opt('A', '每天骑行里程', true),
      opt('B', '载人载货需求', true),
      opt('C', '充电条件', true),
      opt('D', '预算', true),
      opt('E', '当地上牌政策', true),
      opt('F', '顾客的年龄'),
    ],
    solution: '五问是里程、载人载货、充电条件、预算、上牌政策。年龄与选车无关，不该问。',
  },
  {
    id: 'Q202', type: 'choice', dim: '需求挖掘', chapterId: 'C2-1', tags: ['五问', '追问'], pending: false, enabled: true,
    content: '顾客说「我就上下班骑」，接下来最该追问的是？',
    options: [
      opt('A', '您结婚了吗？'),
      opt('B', '您每天来回大概多少公里？', true),
      opt('C', '您以前骑什么牌子的车？'),
      opt('D', '您在哪个单位上班？'),
    ],
    solution: '「上下班骑」只说了用途，里程才是选电池配置的关键。',
  },
  {
    id: 'Q203', type: 'judge', dim: '需求挖掘', chapterId: 'C2-1', tags: ['五问'], pending: false, enabled: true,
    content: '需求五问必须一次性问完，顾客不回答就重复问，直到答为止。',
    options: [opt('T', '正确'), opt('F', '错误', true)],
    solution: '一次问一两个；顾客不答时先给价值，再换角度问，反复追问会惹烦顾客。',
  },
  {
    id: 'Q204', type: 'blank', dim: '需求挖掘', chapterId: 'C2-2', tags: ['五问', '载人'], pending: false, enabled: true,
    content: '顾客说「我还得接孩子」，说明要重点确认______需求。',
    blanks: [{ key: 'b1', answer: '载人|带人|后座|接孩子', regex: true }],
    solution: '接孩子对应载人载货需求，要确认后座能否坐人、额定载重。',
  },
  {
    id: 'Q205', type: 'text', dim: '需求挖掘', chapterId: 'C2-2', tags: ['开场', '拒绝'], pending: false, enabled: true,
    content: '顾客说「我先随便看看」，请写一句能自然切入需求挖掘的回应。',
    answerText: '随便看看没关系。我先跟您确认下，平时主要是上下班骑还是接孩子用？这样我介绍的时候能挑对您有用的讲。',
    keywords: ['平时', '用途', '怎么用', '上下班', '接孩子'],
    solution: '先接住顾客的话，再用一个开放问题切入，不要硬问预算。',
  },
  {
    id: 'Q206', type: 'choice', dim: '需求挖掘', chapterId: 'C2-2', tags: ['预算'], pending: false, enabled: true,
    content: '关于预算，哪种问法最不容易引起抵触？',
    options: [
      opt('A', '「您预算多少？」'),
      opt('B', '「您打算花多少钱？」'),
      opt('C', '结合用途给区间让顾客确认，比如「您是看三千以内的，还是可以往上走一点？」', true),
      opt('D', '预算不用问，直接推荐最贵的'),
    ],
    solution: '直接问预算容易被当成套路；给区间让顾客确认，接受度更高。',
  },

  /* ---- C3 产品知识 ---- */
  {
    id: 'Q301', type: 'choice', dim: '产品知识', chapterId: 'C3-2', tags: ['续航'], pending: false, enabled: true,
    content: '下列关于续航的说法，正确的是？',
    options: [
      opt('A', '续航只取决于电池容量，其他都不影响'),
      opt('B', '载重、气温、路况、胎压、骑行习惯都会影响实际续航', true),
      opt('C', '续航只取决于车速'),
      opt('D', '同一辆车谁骑都一样远'),
    ],
    solution: '实际续航受多重因素影响，这也是不能报死数字的原因。',
  },
  {
    id: 'Q302', type: 'judge', dim: '产品知识', chapterId: 'C3-2', tags: ['续航', '冬季'], pending: false, enabled: true,
    content: '冬天续航比夏天短属于正常现象。',
    options: [opt('T', '正确', true), opt('F', '错误')],
    solution: '低温下电池可用容量下降，冬季续航变短属正常。',
  },
  {
    id: 'Q303', type: 'choice', dim: '产品知识', chapterId: 'C3-2', tags: ['续航', '口径'], pending: false, enabled: true,
    content: '顾客问某款车的官方续航里程，导购应该怎么做？',
    options: [
      opt('A', '凭印象报一个数字'),
      opt('B', '说「绝对能跑 XX 公里」'),
      opt('C', '查官方参数表后按实际口径告知，并说明影响因素', true),
      opt('D', '说「我不知道」就结束话题'),
    ],
    solution: '查证后按口径告知 + 说明影响因素，是唯一既准确又不踩线的做法。',
  },
  {
    id: 'Q304', type: 'blank', dim: '产品知识', chapterId: 'C3-3', tags: ['续航', '待补充'], pending: true, enabled: false,
    content: '【待门店补充】本门店主力在售车型的官方续航里程为______公里。',
    blanks: [{ key: 'b1', answer: '待门店补充' }],
    solution: '门店补齐官方参数表后启用本题。',
  },
  {
    id: 'Q305', type: 'choice', multiple: true, dim: '产品知识', chapterId: 'C3-1', tags: ['FAB'], pending: false, enabled: true,
    content: '【多选】用 FAB 讲车时，正确的做法是？',
    options: [
      opt('A', '把参数表从头念到尾'),
      opt('B', '把参数翻译成顾客场景下能得到的好处', true),
      opt('C', '参数越高越好，全部讲一遍'),
      opt('D', '结合顾客需求挑相关的两三个参数讲', true),
    ],
    solution: 'FAB 的核心是属性→优势→好处，并且只讲跟顾客需求相关的部分。',
  },
  {
    id: 'Q306', type: 'blank', dim: '产品知识', chapterId: 'C3-3', tags: ['质保', '待补充'], pending: true, enabled: false,
    content: '【待门店补充】本品牌电池质保年限为______年。',
    blanks: [{ key: 'b1', answer: '待门店补充' }],
    solution: '门店补齐保修卡条款后启用本题。',
  },
  {
    id: 'Q307', type: 'choice', dim: '产品知识', chapterId: 'C3-2', tags: ['载重', '口径'], pending: false, enabled: true,
    content: '顾客问「这车能带几个人、拉多少货」，正确做法是？',
    options: [
      opt('A', '「随便带，没问题」'),
      opt('B', '「两百斤没问题，超载也没事」'),
      opt('C', '查官方参数表的额定载重后如实告知', true),
      opt('D', '「泡水也能骑，载重不用管」'),
    ],
    solution: '夸大载重踩红线，必须按官方额定载重如实告知。',
  },

  /* ---- C4 异议处理 / 成交引导 ---- */
  {
    id: 'Q401', type: 'choice', dim: '异议处理', chapterId: 'C4-1', tags: ['价格'], pending: false, enabled: true,
    content: '顾客说「网上便宜三百，你直接给我抹平」，最合适的回应是？',
    options: [
      opt('A', '直接降价三百'),
      opt('B', '说「网上都是假的，别信」'),
      opt('C', '说明线上线下在配置、售后、安装上的口径差异，用政策 / 赠品 / 总账替代降价', true),
      opt('D', '说「这已经是最低价了」'),
    ],
    solution: '直接降价会坐实报价虚高；否定线上会显得心虚。讲差异 + 给替代方案才是正解。',
  },
  {
    id: 'Q402', type: 'judge', dim: '异议处理', chapterId: 'C4-2', tags: ['竞品'], pending: false, enabled: true,
    content: '顾客拿竞品比价时，可以贬低竞品来凸显自己的优势。',
    options: [opt('T', '正确'), opt('F', '错误', true)],
    solution: '贬低竞品踩误导红线，也会让顾客觉得不专业。',
  },
  {
    id: 'Q403', type: 'choice', multiple: true, dim: '异议处理', chapterId: 'C4-1', tags: ['价格', '替代方案'], pending: false, enabled: true,
    content: '【多选】应对价格异议时，可以用的替代方案有哪些？',
    options: [
      opt('A', '门店当日政策、补贴、以旧换新', true),
      opt('B', '头盔、雨衣、锁等赠品', true),
      opt('C', '算总账：每天电费、保养、售后便利', true),
      opt('D', '私下返现'),
    ],
    solution: '政策、赠品、总账是三大替代方案；私下返现踩红线。',
  },
  {
    id: 'Q404', type: 'choice', dim: '异议处理', chapterId: 'C4-2', tags: ['顾虑'], pending: false, enabled: true,
    content: '顾客说「我回去想想」，通常意味着什么？',
    options: [
      opt('A', '一定不会买了'),
      opt('B', '还有一个没说出口的顾虑，需要问出来', true),
      opt('C', '不用再管了'),
      opt('D', '应该立刻降价'),
    ],
    solution: '「回去想想」多数是残留顾虑，此时该问清顾虑，而不是催或降价。',
  },
  {
    id: 'Q405', type: 'text', dim: '异议处理', chapterId: 'C4-2', tags: ['竞品', '价格'], pending: false, enabled: true,
    content: '顾客说「别家同款便宜五百」，请写一段不诋毁竞品、也不降价的回应。',
    answerText: '别家那个价位确实有竞争力。不过您可以对比下配置、售后和安装这几块，我们这边是包含在内的。算下来总账其实差不了多少，我给您算一下。',
    keywords: ['配置', '售后', '总账', '政策', '价值'],
    solution: '承认对方有竞争力 → 拉回自身价值 → 用总账收尾，全程不评价竞品好坏。',
  },
  {
    id: 'Q406', type: 'judge', dim: '成交引导', chapterId: 'C4-3', tags: ['成交信号'], pending: false, enabled: true,
    content: '顾客主动问「今天能骑走吗」，属于成交信号。',
    options: [opt('T', '正确', true), opt('F', '错误')],
    solution: '开始问具体细节（现车、上牌、定金）就是成交信号。',
  },
  {
    id: 'Q407', type: 'choice', dim: '成交引导', chapterId: 'C4-3', tags: ['成交信号', '下一步'], pending: false, enabled: true,
    content: '识别到成交信号后，导购应该怎么做？',
    options: [
      opt('A', '反复催促顾客下单'),
      opt('B', '给出明确下一步（现车 / 调车 / 定金 / 手续）并当场确认', true),
      opt('C', '说「您再看看」'),
      opt('D', '继续讲参数表'),
    ],
    solution: '成交信号出现后不要再讲参数，要给可执行的下一步并当场确认。',
  },
];

/* ------------------------------ 试卷 ------------------------------ */

export const DEFAULT_PAPERS: ExamPaper[] = [
  {
    id: 'P1', name: '合规底线通关考', enabled: true, courseId: 'C1',
    desc: '覆盖九条红线、官方口径兜底与越权承诺，全部为必答题。',
    strategy: { type: 'fixed', questionIds: ['Q101', 'Q102', 'Q103', 'Q104', 'Q105', 'Q106'] },
    durationMinutes: 15, passScore: 80, weights: {}, maxAttempts: 0, sceneByDim: {},
  },
  {
    id: 'P2', name: '需求挖掘通关考', enabled: true, courseId: 'C2',
    desc: '从需求挖掘题库随机抽 4 题，每次题目不同。',
    strategy: { type: 'random', count: 4, dims: ['需求挖掘'], tags: [], chapterIds: [] },
    durationMinutes: 10, passScore: 80, weights: {}, maxAttempts: 0, sceneByDim: {},
  },
  {
    id: 'P3', name: '产品知识与口径通关考', enabled: true, courseId: 'C3',
    desc: '只考可确证的通用逻辑与口径，门店资料补齐后自动纳入更多题目。',
    strategy: { type: 'random', count: 4, dims: ['产品知识'], tags: [], chapterIds: [] },
    durationMinutes: 10, passScore: 80, weights: {}, maxAttempts: 0, sceneByDim: {},
  },
  {
    id: 'P4', name: '异议处理与成交通关考', enabled: true, courseId: 'C4',
    desc: '价格异议、竞品对比、成交信号，全部必答。',
    strategy: { type: 'fixed', questionIds: ['Q401', 'Q402', 'Q403', 'Q404', 'Q405', 'Q406', 'Q407'] },
    durationMinutes: 15, passScore: 80, weights: {}, maxAttempts: 0, sceneByDim: {},
  },
];

/* ------------------------------ 规范化 ------------------------------ */

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const bool = (v: unknown, fallback = false): boolean => (typeof v === 'boolean' ? v : fallback);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : [];
const isDim = (v: unknown): v is DimKey => DIM_KEYS.includes(v as DimKey);

function normalizeOptions(v: unknown): ChoiceOption[] {
  if (!Array.isArray(v)) return [];
  return v.map((raw, i) => {
    const o = (raw || {}) as Record<string, unknown>;
    return {
      id: str(o.id) || String.fromCharCode(65 + i),
      content: str(o.content),
      correct: bool(o.correct),
    };
  }).filter((o) => o.content);
}

function normalizeBlanks(v: unknown): BlankItem[] {
  if (!Array.isArray(v)) return [];
  return v.map((raw, i) => {
    const b = (raw || {}) as Record<string, unknown>;
    return { key: str(b.key) || `b${i + 1}`, answer: str(b.answer), regex: bool(b.regex) };
  }).filter((b) => b.answer);
}

export function normalizeQuestion(input: unknown, fallback?: Question): Question {
  const src = (input || {}) as Record<string, unknown>;
  const base: Question = fallback || {
    id: '', type: 'choice', content: '', dim: '产品知识', tags: [], pending: false, enabled: true,
  };
  const type = (['choice', 'judge', 'blank', 'text'] as const).includes(src.type as Question['type'])
    ? (src.type as Question['type']) : base.type;
  const q: Question = {
    id: str(src.id, base.id),
    type,
    content: str(src.content, base.content),
    dim: isDim(src.dim) ? src.dim : base.dim,
    chapterId: str(src.chapterId, base.chapterId || '') || undefined,
    tags: src.tags === undefined ? base.tags : strList(src.tags),
    pending: bool(src.pending, base.pending),
    enabled: bool(src.enabled, base.enabled),
    solution: str(src.solution, base.solution || '') || undefined,
  };
  if (type === 'choice' || type === 'judge') {
    q.options = normalizeOptions(src.options ?? base.options);
    q.multiple = type === 'choice' ? bool(src.multiple, base.multiple) : false;
  } else if (type === 'blank') {
    q.blanks = normalizeBlanks(src.blanks ?? base.blanks);
  } else {
    q.answerText = str(src.answerText, base.answerText || '');
    q.keywords = src.keywords === undefined ? (base.keywords || []) : strList(src.keywords);
  }
  return q;
}

export function normalizeQuestionList(input: unknown): Question[] {
  if (!Array.isArray(input)) return DEFAULT_QUESTIONS;
  const seen = new Set<string>();
  const out: Question[] = [];
  input.forEach((raw) => {
    const q = normalizeQuestion(raw);
    if (!q.id || seen.has(q.id)) return;
    seen.add(q.id);
    out.push(q);
  });
  return out.length ? out : DEFAULT_QUESTIONS;
}

function normalizeChapter(input: unknown, fallback?: Chapter): Chapter {
  const src = (input || {}) as Record<string, unknown>;
  const base: Chapter = fallback || {
    id: '', title: '', content: '', keyPoints: [], questionIds: [], sceneIds: [], pending: false,
  };
  return {
    id: str(src.id, base.id),
    title: str(src.title, base.title),
    content: str(src.content, base.content),
    keyPoints: src.keyPoints === undefined ? base.keyPoints : strList(src.keyPoints),
    questionIds: src.questionIds === undefined ? base.questionIds : strList(src.questionIds),
    sceneIds: src.sceneIds === undefined ? base.sceneIds : strList(src.sceneIds),
    pending: bool(src.pending, base.pending),
  };
}

export function normalizeCourse(input: unknown, fallback?: Course): Course {
  const src = (input || {}) as Record<string, unknown>;
  const base: Course = fallback || {
    id: '', name: '', enabled: true, order: 99, goal: '', chapters: [],
    paperId: '', sceneIds: [], requireStudyBeforeExam: true,
  };
  const chapters = Array.isArray(src.chapters)
    ? src.chapters.map((c, i) => normalizeChapter(c, base.chapters[i]))
      .filter((c) => c.id && c.title)
    : base.chapters;
  return {
    id: str(src.id, base.id),
    name: str(src.name, base.name),
    enabled: bool(src.enabled, base.enabled),
    order: num(src.order, base.order),
    goal: str(src.goal, base.goal),
    chapters,
    paperId: str(src.paperId, base.paperId),
    sceneIds: src.sceneIds === undefined ? base.sceneIds : strList(src.sceneIds),
    requireStudyBeforeExam: bool(src.requireStudyBeforeExam, base.requireStudyBeforeExam),
    updatedAt: str(src.updatedAt) || undefined,
  };
}

export function normalizeCourseList(input: unknown): Course[] {
  if (!Array.isArray(input)) return DEFAULT_COURSES;
  const seen = new Set<string>();
  const out: Course[] = [];
  input.forEach((raw) => {
    const c = normalizeCourse(raw);
    if (!c.id || !c.name || seen.has(c.id)) return;
    seen.add(c.id);
    out.push(c);
  });
  return out.length ? out.sort((a, b) => a.order - b.order) : DEFAULT_COURSES;
}

function normalizeStrategy(input: unknown, fallback: ExamPaper['strategy']): ExamPaper['strategy'] {
  const src = (input || {}) as Record<string, unknown>;
  if (src.type === 'random') {
    return {
      type: 'random',
      count: Math.max(1, num(src.count, 5)),
      dims: Array.isArray(src.dims) ? src.dims.filter(isDim) : [],
      tags: strList(src.tags),
      chapterIds: strList(src.chapterIds),
    };
  }
  if (src.type === 'fixed') {
    return { type: 'fixed', questionIds: strList(src.questionIds) };
  }
  return fallback;
}

export function normalizePaper(input: unknown, fallback?: ExamPaper): ExamPaper {
  const src = (input || {}) as Record<string, unknown>;
  const base: ExamPaper = fallback || {
    id: '', name: '', enabled: true, courseId: '', desc: '',
    strategy: { type: 'fixed', questionIds: [] },
    durationMinutes: 15, passScore: 80, weights: {}, maxAttempts: 0, sceneByDim: {},
  };
  const weights: Record<string, number> = {};
  if (src.weights && typeof src.weights === 'object') {
    Object.entries(src.weights as Record<string, unknown>).forEach(([k, v]) => {
      const n = num(v, 1);
      if (n > 0) weights[k] = n;
    });
  } else {
    Object.assign(weights, base.weights);
  }
  const sceneByDim: Record<string, string> = {};
  if (src.sceneByDim && typeof src.sceneByDim === 'object') {
    Object.entries(src.sceneByDim as Record<string, unknown>).forEach(([k, v]) => {
      if (isDim(k) && str(v)) sceneByDim[k] = str(v);
    });
  } else {
    Object.assign(sceneByDim, base.sceneByDim);
  }
  return {
    id: str(src.id, base.id),
    name: str(src.name, base.name),
    enabled: bool(src.enabled, base.enabled),
    courseId: str(src.courseId, base.courseId),
    desc: str(src.desc, base.desc),
    strategy: normalizeStrategy(src.strategy, base.strategy),
    durationMinutes: Math.max(0, num(src.durationMinutes, base.durationMinutes)),
    passScore: Math.min(100, Math.max(0, num(src.passScore, base.passScore))),
    weights,
    maxAttempts: Math.max(0, num(src.maxAttempts, base.maxAttempts)),
    sceneByDim,
    updatedAt: str(src.updatedAt) || undefined,
  };
}

export function normalizePaperList(input: unknown): ExamPaper[] {
  if (!Array.isArray(input)) return DEFAULT_PAPERS;
  const seen = new Set<string>();
  const out: ExamPaper[] = [];
  input.forEach((raw) => {
    const p = normalizePaper(raw);
    if (!p.id || !p.name || seen.has(p.id)) return;
    seen.add(p.id);
    out.push(p);
  });
  return out.length ? out : DEFAULT_PAPERS;
}

export function emptyDimScores(): Record<string, DimScore> {
  return DIM_KEYS.reduce((acc: Record<string, DimScore>, k) => {
    acc[k] = { got: 0, max: 0, rate: 0 };
    return acc;
  }, {});
}
