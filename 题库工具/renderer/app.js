'use strict';

/* ===== 基础常量 ===== */
const SUBJECTS = [
  { folder: '语文', id: 'chinese', label: '语文' },
  { folder: '数学', id: 'math', label: '数学' },
  { folder: '英语', id: 'english', label: '英语' },
  { folder: '日语', id: 'japanese', label: '日语' },
  { folder: '物理', id: 'physics', label: '物理' },
  { folder: '化学', id: 'chemistry', label: '化学' },
  { folder: '生物', id: 'biology', label: '生物' },
  { folder: '政治', id: 'politics', label: '政治' },
  { folder: '历史', id: 'history', label: '历史' },
  { folder: '地理', id: 'geography', label: '地理' }
];

const SUBJECT_ALIASES = {
  chinese: ['chinese', 'chn'],
  math: ['math', 'mathematics'],
  english: ['english', 'eng'],
  japanese: ['japanese'],
  physics: ['physics', 'phy'],
  chemistry: ['chemistry', 'chem'],
  biology: ['biology', 'bio'],
  politics: ['politics', 'pol'],
  history: ['history'],
  geography: ['geography', 'geo']
};

const LEVEL_LABEL = { 1: '基础', 2: '中等', 3: '难题' };
const FIELD_LABEL = {
  schema: '结构', subject: '学科', bank: '题库', id: '编号', kind: '题型',
  q: '题干', o: '选项', a: '答案', why: '解析', h: '提示', lv: '难度', img: '配图'
};

/* ===== 通用函数 ===== */
function pad4(n) { return String(n).padStart(4, '0'); }

function clampText(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function normQ(value) {
  return String(value == null ? '' : value)
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。？?！!、；;：:（）()【】\[\]「」『』]/g, '');
}

function unique(list) { return Array.from(new Set(list)); }

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function todayStr() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1).replace(/\.0$/, '') + ' KB';
  return (n / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB';
}

function joinPath(dir) {
  const rest = Array.prototype.slice.call(arguments, 1);
  return String(dir || '').replace(/[\\/]+$/, '') + '\\' + rest.join('\\');
}

function shortPath(path, max) {
  const p = String(path || '');
  max = max || 46;
  if (p.length <= max) return p;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return p.slice(0, head) + '…' + p.slice(p.length - tail);
}

function samePath(a, b) {
  return String(a || '').replace(/[\\/]+$/, '').toLowerCase()
    === String(b || '').replace(/[\\/]+$/, '').toLowerCase();
}

function guessSubject(text) {
  const raw = String(text || '');
  const lower = raw.toLowerCase();
  for (const s of SUBJECTS) {
    if (raw.indexOf(s.folder) >= 0) return s.id;
  }
  for (const s of SUBJECTS) {
    const alias = SUBJECT_ALIASES[s.id] || [];
    if (alias.some((a) => lower.indexOf(a) >= 0)) return s.id;
  }
  return '';
}

function nextVersion(oldVersion, today) {
  const day = today || todayStr();
  const old = clampText(oldVersion, 32);
  if (!old) return day;
  if (old === day) return day + '.2';
  if (old.indexOf(day + '.') === 0) {
    const n = Number(old.slice(day.length + 1));
    return day + '.' + (Number.isFinite(n) && n >= 2 ? n + 1 : 2);
  }
  return day;
}

function bankStats(bank) {
  const judge = Array.isArray(bank && bank.judge) ? bank.judge : [];
  const choice = Array.isArray(bank && bank.choice) ? bank.choice : [];
  return { judge: judge.length, choice: choice.length, total: judge.length + choice.length };
}

function maxSuffix(items, subjectId, kind) {
  let max = 0;
  const re = new RegExp('^' + subjectId + '-' + kind + '(\\d{1,4})$');
  for (const item of Array.isArray(items) ? items : []) {
    const m = re.exec(String(item && item.id ? item.id : ''));
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

function validateLocal(question) {
  const errors = [];
  const q = question || {};
  const text = clampText(q.q, 300);
  if (text.length < 4) errors.push({ field: 'q', message: '题干至少 4 个字' });
  if (q.kind === 'choice') {
    const options = Array.isArray(q.options) ? q.options : [];
    if (options.length !== 4 || options.some((x) => !clampText(x, 200))) {
      errors.push({ field: 'o', message: '需要 4 个非空选项' });
    }
    const a = Number(q.answer);
    if (!Number.isInteger(a) || a < 0 || a > 3) {
      errors.push({ field: 'a', message: '请选择正确选项 A–D' });
    }
  } else if (q.kind === 'judge') {
    if (typeof q.answer !== 'boolean') errors.push({ field: 'a', message: '请选择正确 / 错误' });
  } else {
    errors.push({ field: 'kind', message: '无法判断是判断题还是选择题' });
  }
  if (clampText(q.why, 500).length < 5) errors.push({ field: 'why', message: '解析至少 5 个字' });
  if (clampText(q.hint, 300).length < 3) errors.push({ field: 'h', message: '知识点提示至少 3 个字' });
  if (![1, 2, 3].includes(Number(q.level))) errors.push({ field: 'lv', message: '难度需为 1 / 2 / 3' });
  const images = Array.isArray(q.images) ? q.images : [];
  if (images.some((img) => Number(img && img.size) > 3 * 1024 * 1024)) {
    errors.push({ field: 'img', message: '单张配图不能超过 3 MB' });
  }
  if (images.length > 30) errors.push({ field: 'img', message: '每条题目最多 30 张配图' });
  return errors;
}

/* ===== 演示数据 ===== */
const DEMO_IMAGE = (function () {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="210" viewBox="0 0 360 210">'
    + '<rect width="360" height="210" fill="#fbf7ee"/>'
    + '<path d="M48 168 L312 168 L312 92 Z" fill="#efe6d4" stroke="#8a7a5f" stroke-width="2"/>'
    + '<rect x="148" y="112" width="48" height="30" rx="2" fill="#e2d3b6" stroke="#6b5a3c" stroke-width="2" transform="rotate(-24 172 127)"/>'
    + '<line x1="198" y1="112" x2="238" y2="92" stroke="#b23a2e" stroke-width="2" marker-end="url(#arr)"/>'
    + '<line x1="150" y1="132" x2="112" y2="152" stroke="#b23a2e" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#arr)"/>'
    + '<text x="58" y="64" font-family="serif" font-size="14" fill="#4a4238">斜面倾角 θ</text>'
    + '<text x="228" y="150" font-family="serif" font-size="12" fill="#7a7060">匀速下滑</text>'
    + '<defs><marker id="arr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#b23a2e"/></marker></defs>'
    + '</svg>';
  return {
    id: 'img-demo-1',
    name: '斜面示意图.svg',
    mime: 'image/svg+xml',
    size: svg.length,
    dataUrl: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  };
})();

const DEMO_QUESTIONS = [
  {
    kind: 'judge',
    q: '做匀速直线运动的物体，所受合外力一定为零。',
    options: [], answer: true, answerRaw: '正确',
    why: '匀速直线运动的速度大小和方向都不变，加速度为零；由牛顿第二定律可知合外力为零。',
    hint: '考点是牛顿第二定律与运动状态的关系。',
    level: 1, images: [], warnings: ['答案来自卷尾']
  },
  {
    kind: 'judge',
    q: '物体速度为零时，加速度一定为零。',
    options: [], answer: false, answerRaw: '错误',
    why: '速度为零只表示瞬时静止，加速度可以不为零，例如竖直上抛到最高点的瞬间。',
    hint: '区分速度与加速度，注意上抛最高点的例子。',
    level: 2, images: [], warnings: ['答案来自卷尾']
  },
  {
    kind: 'judge',
    q: '滑动摩擦力的方向总是与物体相对运动的方向相反。',
    options: [], answer: true, answerRaw: '正确',
    why: '滑动摩擦力阻碍接触面间的相对运动，方向与相对运动方向相反，与物体对地运动方向不一定相反。',
    hint: '注意「相对运动」四个字。',
    level: 2, images: [], warnings: []
  },
  {
    kind: 'choice',
    q: '下列物理量中，属于矢量的是',
    options: ['路程', '时间', '速度', '质量'], answer: 2, answerRaw: 'C',
    why: '速度既有大小又有方向，是矢量；路程、时间、质量只有大小。',
    hint: '矢量同时具有大小和方向。',
    level: 1, images: [], warnings: ['选项来自 PDF，已自动拆分']
  },
  {
    kind: 'choice',
    q: '如图所示，物块沿斜面匀速下滑，关于它受到的力，下列说法正确的是',
    options: ['只受重力和支持力', '受重力、支持力和沿斜面向上的摩擦力', '受重力、支持力和沿斜面向下的摩擦力', '受重力、支持力、摩擦力和下滑力'],
    answer: 1, answerRaw: 'B',
    why: '匀速下滑时合力为零，沿斜面方向重力的分力与摩擦力平衡，摩擦力方向沿斜面向上。',
    hint: '先判断运动状态，再沿斜面方向列平衡式。',
    level: 3, images: [DEMO_IMAGE], warnings: ['已识别配图 1 张']
  },
  {
    kind: 'choice',
    q: '某物体做自由落体运动，第 2 s 内下落的距离约为（取 g = 10 m/s²）',
    options: ['5 m', '10 m', '15 m', '20 m'], answer: 2, answerRaw: 'C',
    why: '第 2 s 内位移为 ½g(2² − 1²) = 15 m。',
    hint: '自由落体位移与时间的平方成正比。',
    level: 2, images: [], warnings: []
  }
];

/* ===== 演示模式接口 ===== */
function mkJudge(subject, n, q, a, why, h, lv) {
  return { id: subject + '-j' + pad4(n), q: q, a: a, why: why, h: h, lv: lv };
}
function mkChoice(subject, n, q, o, a, why, h, lv) {
  return { id: subject + '-c' + pad4(n), q: q, o: o, a: a, why: why, h: h, lv: lv };
}

function createMockApi() {
  const STORE = new Map();
  const IMAGES = new Map();
  const DIR1 = 'D:\\高考资料\\题库';
  const DIR2 = 'C:\\Users\\罗老师\\AppData\\Roaming\\GaokaoCountdown\\backups\\题库';
  const DIR3 = 'E:\\知识百宝箱\\题库';
  let lastDir = DIR1;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms || 140));
  const key = (dir, subject) => dir + '|' + subject;
  const subjectOf = (id) => SUBJECTS.find((s) => s.id === id);

  const MOCK_AI_PROVIDERS = [
    {
      id: 'kilo', name: 'Kilo 免费池', baseUrl: 'https://api.kilo.ai/api/gateway/',
      model: 'kilo-auto/free', noKey: true,
      hint: '无需密钥，直连 Kilo 免费池；高峰期可能排队',
      presets: ['kilo-auto/free'],
      models: [{ id: 'kilo-auto/free', name: 'Auto Free · 自动路由' }]
    },
    {
      id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/',
      model: 'glm-4.7-flash', noKey: false,
      hint: 'GLM-4.7-Flash 输入输出全免，调用 API 不强制实名',
      presets: ['glm-4.7-flash', 'glm-4-flash-250414'],
      models: [{ id: 'glm-4.7-flash', name: 'GLM-4.7 Flash' }]
    },
    {
      id: 'custom', name: '自定义', baseUrl: '', model: '', noKey: false,
      hint: '任意兼容 OpenAI Chat Completions 的地址与模型；本机网关可免密钥',
      presets: [], models: []
    }
  ];
  const mockAi = { enabled: true, provider: 'kilo', baseUrl: '', model: '', keys: {} };

  function mockAiProvider(id) {
    return MOCK_AI_PROVIDERS.find((p) => p.id === id) || MOCK_AI_PROVIDERS[0];
  }

  function mockAiPublic() {
    const provider = mockAiProvider(mockAi.provider);
    const baseUrl = mockAi.baseUrl || provider.baseUrl || '';
    const model = mockAi.model || provider.model || '';
    const keyless = !!provider.noKey;
    const hasKey = !!mockAi.keys[provider.id];
    const ready = !!baseUrl && !!model && (keyless || hasKey);
    let readyError = '';
    if (!baseUrl) readyError = '请先填写接口地址';
    else if (!model) readyError = '请先填写模型名';
    else if (!keyless && !hasKey) readyError = '还没有 API Key，请先在 AI 设置里添加';
    return {
      ok: true, enabled: mockAi.enabled !== false, provider: provider.id, providerName: provider.name,
      baseUrl: baseUrl, model: model, hasKey: hasKey, noKey: keyless, ready: ready, readyError: readyError,
      presets: (provider.presets || []).slice(), hint: provider.hint || '', keyUrl: provider.keyUrl || '',
      providers: MOCK_AI_PROVIDERS.map((p) => Object.assign({}, p, {
        noKey: !!p.noKey,
        presets: (p.presets || []).slice(),
        models: (p.models || []).map((m) => Object.assign({}, m))
      }))
    };
  }

  function putBank(dir, subject, bank) { STORE.set(key(dir, subject), bank); }

  putBank(DIR1, 'physics', {
    schema: 1, subject: 'physics', version: '2026-11-28', updatedAt: '2026-11-28',
    judge: [
      mkJudge('physics', 1, '力是改变物体运动状态的原因。', true,
        '牛顿第一定律指出，力不是维持运动的原因，而是改变运动状态的原因。',
        '考点是力与运动状态的关系。', 1),
      mkJudge('physics', 2, '物体做匀速圆周运动时，所受合外力为零。', false,
        '匀速圆周运动的速度方向不断改变，存在向心加速度，合外力提供向心力，不为零。',
        '注意速度是矢量，方向变化也算变速。', 2)
    ],
    choice: [
      mkChoice('physics', 1, '在国际单位制中，力的单位是', ['千克', '牛顿', '焦耳', '瓦特'], 1,
        '力的单位是牛顿，符号 N；千克是质量单位，焦耳是能量单位，瓦特是功率单位。',
        '区分力、质量、能量与功率的单位。', 1),
      mkChoice('physics', 2, '物体从静止开始做自由落体运动，第 1 s 内下落的距离约为（取 g = 10 m/s²）',
        ['5 m', '10 m', '15 m', '20 m'], 0,
        '第 1 s 内位移为 ½ × 10 × 1² = 5 m。',
        '自由落体位移公式 s = ½gt²。', 1)
    ]
  });

  putBank(DIR1, 'math', {
    schema: 1, subject: 'math', version: '2026-11-30', updatedAt: '2026-11-30',
    judge: [
      mkJudge('math', 1, '若函数 f(x) 在 x₀ 处可导，则它在该点一定连续。', true,
        '可导必连续，连续不一定可导，例如 y = |x| 在 x = 0 处连续但不可导。',
        '考点是导数与连续的关系，注意反例。', 2),
      mkJudge('math', 2, '两个无理数的和一定是无理数。', false,
        '反例：√2 与 −√2 的和为 0，0 是有理数。',
        '判断命题为假，举出一个反例即可。', 2)
    ],
    choice: [
      mkChoice('math', 1, '复数 (1 + i)/(1 − i) 的化简结果是', ['i', '−i', '1', '−1'], 0,
        '分子分母同乘分母的共轭 1 + i，得 (1 + i)²/2 = 2i/2 = i。',
        '考点是复数除法：分子分母同乘分母的共轭复数。', 1),
      mkChoice('math', 2, '函数 y = x² 在 x = 1 处的切线斜率为', ['0', '1', '2', '3'], 2,
        '由 y′ = 2x，在 x = 1 处斜率为 2。',
        '导数的几何意义是切线的斜率。', 1)
    ]
  });

  putBank(DIR1, 'chinese', {
    schema: 1, subject: 'chinese', version: '2026-11-26', updatedAt: '2026-11-26',
    judge: [
      mkJudge('chinese', 1, '「落霞与孤鹜齐飞，秋水共长天一色」出自王勃的《滕王阁序》。', true,
        '该句出自初唐王勃的《滕王阁序》，是骈文名句。',
        '记住名句与作者的对应关系。', 1)
    ],
    choice: [
      mkChoice('chinese', 1, '「先天下之忧而忧，后天下之乐而乐」出自哪位作者',
        ['范仲淹', '欧阳修', '苏轼', '王安石'], 0,
        '该句出自范仲淹《岳阳楼记》，表达忧国忧民的情怀。',
        '注意《岳阳楼记》与《醉翁亭记》的作者区分。', 1)
    ]
  });

  putBank(DIR1, 'chemistry', {
    schema: 1, subject: 'chemistry', version: '2026-11-27', updatedAt: '2026-11-27',
    judge: [
      mkJudge('chemistry', 1, '同温同压下，相同体积的任何气体都含有相同数目的分子。', true,
        '由阿伏加德罗定律，同温同压下相同体积的气体物质的量相同，分子数相同。',
        '考点是阿伏加德罗定律的适用条件。', 2)
    ],
    choice: [
      mkChoice('chemistry', 1, '下列物质中，属于电解质的是', ['铜', '蔗糖', '氯化钠', '酒精'], 2,
        '氯化钠溶于水或熔融时能导电，是电解质；铜是单质，蔗糖与酒精是非电解质。',
        '电解质必须是化合物，单质既不是电解质也不是非电解质。', 1)
    ]
  });

  putBank(DIR1, 'english', {
    schema: 1, subject: 'english', version: '2026-11-25', updatedAt: '2026-11-25',
    judge: [],
    choice: [
      mkChoice('english', 1, 'She ___ to school by bike every day.', ['go', 'goes', 'going', 'gone'], 1,
        '主语 She 是第三人称单数，一般现在时谓语动词用 goes。',
        '注意一般现在时第三人称单数的词形变化。', 1)
    ]
  });

  function scan(dir) {
    const subjects = SUBJECTS.map((s) => {
      const bank = STORE.get(key(dir, s.id));
      return {
        folder: s.folder,
        id: s.id,
        label: s.label,
        file: joinPath(dir, s.folder, 'bank.json'),
        hasFolder: true,
        hasBank: Boolean(bank),
        judge: bank && Array.isArray(bank.judge) ? bank.judge.length : 0,
        choice: bank && Array.isArray(bank.choice) ? bank.choice.length : 0,
        version: bank ? bank.version || '' : '',
        updatedAt: bank ? bank.updatedAt || '' : '',
        error: ''
      };
    });
    return { dir: dir, ok: true, hasManifest: dir !== DIR3, subjects: subjects };
  }

  function readBank(dir, subjectId) {
    const subject = subjectOf(subjectId);
    const file = subject ? joinPath(dir, subject.folder, 'bank.json') : '';
    const bank = STORE.get(key(dir, subjectId));
    if (!bank) return { exists: false, path: file, bank: null, stats: null, images: {} };
    const images = {};
    for (const item of [].concat(bank.judge || [], bank.choice || [])) {
      const dataUrls = IMAGES.get(key(dir, subjectId) + '|' + item.id);
      if (dataUrls) images[item.id] = dataUrls;
    }
    return {
      exists: true,
      path: file,
      bank: bank,
      stats: bankStats(bank),
      images: images,
      validation: { valid: true, errors: [], warnings: [], stats: Object.assign({ version: bank.version, updatedAt: bank.updatedAt }, bankStats(bank)) }
    };
  }

  function demoQuestions() {
    return DEMO_QUESTIONS.map((q, i) => Object.assign({}, q, {
      uid: 'q' + (i + 1),
      options: (q.options || []).slice(),
      images: (q.images || []).map((img) => Object.assign({}, img)),
      warnings: (q.warnings || []).slice()
    }));
  }

  function demoStats(questions) {
    return {
      total: questions.length,
      judge: questions.filter((q) => q.kind === 'judge').length,
      choice: questions.filter((q) => q.kind === 'choice').length,
      unknown: questions.filter((q) => q.kind !== 'judge' && q.kind !== 'choice').length,
      withAnswer: questions.filter((q) => q.answer !== null && q.answer !== undefined && q.answer !== '').length,
      withWhy: questions.filter((q) => String(q.why || '').trim().length >= 5).length,
      withHint: questions.filter((q) => String(q.hint || '').trim().length >= 3).length,
      withImage: questions.filter((q) => Array.isArray(q.images) && q.images.length).length
    };
  }

  function demoResult(source) {
    const questions = demoQuestions();
    return {
      ok: true,
      source: source,
      questions: questions,
      warnings: ['第 1、2 题的答案来自卷尾答案区', '第 5 题识别到 1 张配图'],
      stats: demoStats(questions),
      answerSection: { found: true },
      aiText: '演示原文：\n1. 做匀速直线运动的物体，所受合外力一定为零。\n答案：正确\n解析：加速度为零，合外力为零。',
      aiTitle: '演示文档 · 力学专题',
      answerOnly: false
    };
  }

  return {
    aiConfig: async function () {
      await wait(80);
      return mockAiPublic();
    },
    aiSaveConfig: async function (payload) {
      await wait(120);
      const p = payload || {};
      if (typeof p.enabled === 'boolean') mockAi.enabled = p.enabled;
      if (typeof p.provider === 'string') mockAi.provider = mockAiProvider(p.provider).id;
      if (typeof p.baseUrl === 'string') mockAi.baseUrl = p.baseUrl;
      if (typeof p.model === 'string') mockAi.model = p.model;
      return mockAiPublic();
    },
    aiSaveKey: async function (value, providerId) {
      await wait(120);
      const key = String(value || '').replace(/\s+/g, '');
      const id = mockAiProvider(providerId || mockAi.provider).id;
      if (!key) delete mockAi.keys[id];
      else mockAi.keys[id] = key;
      return mockAiPublic();
    },
    aiClearKey: async function () {
      await wait(100);
      delete mockAi.keys[mockAi.provider];
      return mockAiPublic();
    },
    aiTest: async function () {
      await wait(760);
      const pub = mockAiPublic();
      if (!pub.ready) return { ok: false, error: pub.readyError || 'AI 还没有配置好' };
      return {
        ok: true, latencyMs: 1180, model: pub.model,
        providerName: pub.providerName, content: '连接正常，模型已响应。'
      };
    },
    aiEnhance: async function (payload) {
      await wait(900);
      const p = payload || {};
      const pub = mockAiPublic();
      if (!pub.ready) return { ok: false, error: pub.readyError || 'AI 还没有配置好' };
      const list = (Array.isArray(p.questions) ? p.questions : []).map((q) => Object.assign({}, q, {
        options: (q.options || []).slice(),
        images: (q.images || []).slice(),
        warnings: (q.warnings || []).slice()
      }));
      if (!list.length) {
        const restored = [
          {
            uid: 'ai1', kind: 'judge', q: '演示：AI 根据答案还原的题干一。', options: [],
            answer: true, answerRaw: '正确', why: '演示解析：由答案与解析反推题干。',
            hint: '演示提示：先定位题干关键词。', level: 2, images: [],
            warnings: ['AI 生成或补全，请核对'], aiFilled: true
          },
          {
            uid: 'ai2', kind: 'choice', q: '演示：AI 根据答案还原的题干二。',
            options: ['选项 A', '选项 B', '选项 C', '选项 D'], answer: 1, answerRaw: 'B',
            why: '演示解析：由答案字母还原选项。', hint: '演示提示：注意答案对应的字母。',
            level: 2, images: [], warnings: ['AI 生成或补全，请核对'], aiFilled: true
          }
        ];
        return {
          ok: true, questions: restored, filled: 2, added: 2, model: pub.model,
          providerName: pub.providerName, message: 'AI 还原 2 题'
        };
      }
      list.slice(0, 2).forEach((q) => {
        q.hint = 'AI 补充：' + (String(q.hint || '').replace(/^AI 补充：/, '') || '先定位题干关键词，再排除干扰项。');
        q.aiFilled = true;
        q.warnings = (q.warnings || []).concat(['AI 生成或补全，请核对']);
      });
      return {
        ok: true, questions: list, filled: Math.min(2, list.length), added: 0,
        model: pub.model, providerName: pub.providerName,
        message: 'AI 补全 ' + Math.min(2, list.length) + ' 题'
      };
    },
    appInfo: async function () {
      await wait(80);
      return { version: '0.1.0', electron: 'demo', userData: '(浏览器演示)', defaultBankDir: DIR1 };
    },
    detectBankDirs: async function () {
      await wait(220);
      return { dirs: [scan(DIR1), scan(DIR2), scan(DIR3)], lastBankDir: lastDir };
    },
    pickBankDir: async function () {
      await wait(120);
      lastDir = DIR3;
      return scan(DIR3);
    },
    scanBankDir: async function (dir, remember) {
      await wait(160);
      if (remember !== false) lastDir = dir;
      return scan(dir);
    },
    readBank: async function (dir, subjectId) {
      await wait(200);
      return readBank(dir, subjectId);
    },
    pickImportFile: async function () {
      await wait(120);
      return {
        path: joinPath(DIR1, '物理', '2026 届高三物理 · 力学专题.docx'),
        name: '2026 届高三物理 · 力学专题.docx',
        ext: '.docx'
      };
    },
    parseFile: async function (filePath) {
      await wait(760);
      const name = String(filePath || '').split(/[\\/]/).pop() || '导入文档.docx';
      return demoResult({ name: name, path: filePath, ext: '.docx', pages: 2 });
    },
    parseText: async function () {
      await wait(720);
      return demoResult({ name: '粘贴文本', path: '', ext: '.txt', pages: 0 });
    },
    pickImage: function () {
      return new Promise(function (resolve) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
        input.style.position = 'fixed';
        input.style.left = '-9999px';
        document.body.appendChild(input);
        let done = false;
        const finish = function (value) {
          if (done) return;
          done = true;
          try { input.remove(); } catch (_) { /* 已移除 */ }
          resolve(value);
        };
        input.addEventListener('change', function () {
          const file = input.files && input.files[0];
          if (!file) return finish(null);
          if (file.size > 3 * 1024 * 1024) {
            toast('图片超过 3 MB，请压缩后再用', 'error');
            return finish(null);
          }
          const reader = new FileReader();
          reader.onload = function () {
            finish({ id: 'img' + Date.now(), name: file.name, mime: file.type || 'image/png', size: file.size, dataUrl: String(reader.result) });
          };
          reader.onerror = function () { finish(null); };
          reader.readAsDataURL(file);
        });
        input.addEventListener('cancel', function () { finish(null); });
        input.click();
      });
    },
    validateQuestions: async function (questions) {
      await wait(180);
      const results = (questions || []).map(function (q) {
        return { uid: q.uid, errors: validateLocal(q) };
      });
      const invalid = results.filter(function (r) { return r.errors.length; }).length;
      return { valid: invalid === 0, results: results, invalid: invalid };
    },
    exportBank: async function (payload) {
      await wait(340);
      const dir = payload.dir;
      const subjectId = payload.subject;
      const subject = subjectOf(subjectId);
      if (!subject) throw new Error('请选择学科');
      const existing = payload.mergeMode === 'replace' ? null : (STORE.get(key(dir, subjectId)) || null);
      const judge = existing && Array.isArray(existing.judge) ? existing.judge.map(function (x) { return Object.assign({}, x); }) : [];
      const choice = existing && Array.isArray(existing.choice) ? existing.choice.map(function (x) { return Object.assign({}, x); }) : [];
      let nextJudge = maxSuffix(judge, subjectId, 'j') + 1;
      let nextChoice = maxSuffix(choice, subjectId, 'c') + 1;
      const seen = new Set([].concat(judge, choice).map(function (item) { return normQ(item.q); }));
      const skipped = [];
      const added = { judge: 0, choice: 0 };
      const images = [];

      for (const raw of payload.questions || []) {
        if (!raw || (raw.kind !== 'judge' && raw.kind !== 'choice')) {
          skipped.push({ uid: raw && raw.uid, reason: '无法判断题型，已跳过' });
          continue;
        }
        const text = clampText(raw.q, 300);
        if (!text) {
          skipped.push({ uid: raw.uid, reason: '题干为空，已跳过' });
          continue;
        }
        const normalized = normQ(text);
        if (normalized && seen.has(normalized)) {
          skipped.push({ uid: raw.uid, reason: '题干与已有题目重复，已跳过' });
          continue;
        }
        if (normalized) seen.add(normalized);

        const isJudge = raw.kind === 'judge';
        const id = subjectId + (isJudge ? '-j' : '-c') + pad4(isJudge ? nextJudge++ : nextChoice++);
        const item = {
          id: id,
          q: text,
          why: clampText(raw.why, 500) || '（解析待补充）',
          h: clampText(raw.hint, 300) || '（知识点提示待补充）',
          lv: [1, 2, 3].includes(Number(raw.level)) ? Number(raw.level) : 2
        };
        const imgs = Array.isArray(raw.images)
          ? raw.images.filter(function (img) { return img && img.dataUrl; }).slice(0, 30)
          : [];
        if (imgs.length) {
          const rels = imgs.map(function (img, i) {
            return 'images/' + id + '-' + String(i + 1).padStart(2, '0') + imageExt(img.mime);
          });
          item.imgs = rels;
          item.img = rels[0];
          IMAGES.set(key(dir, subjectId) + '|' + id, imgs.map(function (img) { return img.dataUrl; }));
          rels.forEach(function (rel, i) {
            images.push({
              id: id,
              path: joinPath(dir, subject.folder, ...rel.split('/')),
              bytes: Number(imgs[i].size) || 0
            });
          });
        }
        if (isJudge) {
          item.a = raw.answer === true;
          judge.push(item);
          added.judge += 1;
        } else {
          const opts = Array.isArray(raw.options) ? raw.options.slice(0, 4).map(function (x) { return clampText(x, 200); }) : [];
          while (opts.length < 4) opts.push('');
          item.o = opts;
          const a = Number(raw.answer);
          item.a = Number.isInteger(a) && a >= 0 && a <= 3 ? a : 0;
          choice.push(item);
          added.choice += 1;
        }
      }

      const version = nextVersion(existing && existing.version, todayStr());
      const bank = { schema: 1, subject: subjectId, version: version, updatedAt: todayStr(), judge: judge, choice: choice };
      putBank(dir, subjectId, bank);
      return {
        ok: true,
        path: joinPath(dir, subject.folder, 'bank.json'),
        stats: bankStats(bank),
        added: added,
        skipped: skipped,
        warnings: [],
        images: images,
        version: version
      };
    },
    rebuildManifest: async function (dir) {
      await wait(520);
      const lines = [];
      for (const s of SUBJECTS) {
        const bank = STORE.get(key(dir, s.id));
        if (!bank) continue;
        lines.push('[' + s.folder + '] ' + bank.judge.length + ' 判断 / ' + bank.choice.length + ' 选择 · ' + bank.version);
      }
      return {
        ok: true,
        code: 0,
        output: lines.length ? lines.join('\n') + '\n已写入 manifest.json（' + lines.length + ' 个学科）' : '未发现 bank.json，已生成空清单'
      };
    },
    exportDocx: async function (dir, subjectId) {
      await wait(420);
      const info = readBank(dir, subjectId);
      if (!info.exists) throw new Error('该学科还没有 bank.json，请先导出题库');
      return { ok: true, path: joinPath(dir, subjectOf(subjectId).folder, subjectOf(subjectId).folder + '题库核对稿-' + todayStr() + '.docx') };
    },
    exportPdf: async function (dir, subjectId) {
      await wait(460);
      const info = readBank(dir, subjectId);
      if (!info.exists) throw new Error('该学科还没有 bank.json，请先导出题库');
      return { ok: true, path: joinPath(dir, subjectOf(subjectId).folder, subjectOf(subjectId).folder + '题库核对稿-' + todayStr() + '.pdf') };
    },
    openPath: async function () { return { ok: true }; },
    revealPath: async function () { return { ok: true }; },
    windowAction: async function (action) {
      const names = { minimize: '最小化', maximize: '最大化', close: '关闭' };
      toast('演示模式：已模拟「' + (names[action] || action) + '」窗口操作', 'info');
      return { maximized: false };
    }
  };
}

const MOCK_QUERY = /[?&]mock=1(?:&|$)/.test(window.location.search);
const api = (MOCK_QUERY || !window.bankStudio) ? createMockApi() : window.bankStudio;
const MOCK_MODE = MOCK_QUERY || !window.bankStudio;

/* ===== 应用状态 ===== */
const state = {
  bankDir: '',
  bankScan: null,
  dirs: [],
  subject: 'math',
  importTab: 'file',
  importFile: null,
  importText: '',
  options: { mode: 'auto', defaultType: 'auto', defaultLevel: 2 },
  parsing: false,
  parseStep: -1,
  questions: [],
  parseWarnings: [],
  exported: false,
  lastExport: null,
  validation: {},
  mergeMode: 'append',
  view: 'edit',
  search: '',
  kindFilter: 'all',
  issueOnly: false,
  selected: new Set(),
  undo: null,
  preview: { loading: false, data: null, error: '' },
  showAnswers: false,
  appInfo: null,
  busy: {},
  lastParse: null,
  emptyReason: '',
  aiWarning: '',
  aiEnabled: false,
  aiBusy: false,
  aiTesting: false,
  aiSaving: false,
  ai: {
    enabled: true, ready: false, provider: 'kilo', providerName: '', baseUrl: '', model: '',
    hasKey: false, noKey: false, presets: [], providers: [], hint: '', keyUrl: '',
    readyError: '', loading: false
  }
};

const AI_FALLBACK_PROVIDERS = [
  {
    id: 'kilo', name: 'Kilo 免费池', baseUrl: 'https://api.kilo.ai/api/gateway/',
    model: 'kilo-auto/free', noKey: true, hint: '无需密钥，直连 Kilo 免费池；高峰期可能排队',
    presets: ['kilo-auto/free', 'baidu/ernie-5.5-flash-preview:free', 'recursive/flint-v1.1:free'],
    models: [
      { id: 'kilo-auto/free', name: 'Auto Free · 自动路由' },
      { id: 'baidu/ernie-5.5-flash-preview:free', name: 'ERNIE 5.5 Flash · 百度' },
      { id: 'recursive/flint-v1.1:free', name: 'Flint v1.1' }
    ]
  },
  {
    id: 'pollinations', name: 'Pollinations 免费池', baseUrl: 'https://text.pollinations.ai/v1',
    model: 'openai-fast', noKey: true, hint: '无需密钥，匿名额度约每 45 秒 1 次',
    presets: ['openai-fast'], models: [{ id: 'openai-fast', name: 'GPT-OSS 20B · 带思考' }]
  },
  {
    id: 'ovh', name: 'OVH 免费端点', baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1',
    model: 'Meta-Llama-3_3-70B-Instruct', noKey: true, hint: '无需密钥，匿名约每分钟 2 次',
    presets: ['Meta-Llama-3_3-70B-Instruct', 'gpt-oss-120b', 'DeepSeek-V4.1-Flash-1017', 'Qwen3.5-397B-A17B'],
    models: [
      { id: 'Meta-Llama-3_3-70B-Instruct', name: 'Llama 3.3 70B · OVH' },
      { id: 'gpt-oss-120b', name: 'GPT-OSS 120B · OVH' },
      { id: 'DeepSeek-V4.1-Flash-1017', name: 'DeepSeek V4.1 Flash · OVH' },
      { id: 'Qwen3.5-397B-A17B', name: 'Qwen 3.5 397B · OVH' }
    ]
  },
  {
    id: 'llm7', name: 'LLM7 免费池', baseUrl: 'https://api.llm7.io/v1',
    model: 'gpt-oss:20b', noKey: true, hint: '无需密钥，匿名可用 gpt-oss:20b',
    presets: ['gpt-oss:20b'], models: [{ id: 'gpt-oss:20b', name: 'GPT-OSS 20B · LLM7' }]
  },
  {
    id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/',
    model: 'glm-4.7-flash', noKey: false, hint: 'GLM-4.7-Flash 输入输出全免',
    presets: ['glm-4.7-flash'], models: [{ id: 'glm-4.7-flash', name: 'GLM-4.7 Flash' }]
  },
  {
    id: 'sensenova', name: '商汤日日新', baseUrl: 'https://token.sensenova.cn/v1/',
    model: 'sensenova-6.8-flash-lite', noKey: false, hint: '登录后可用免费模型',
    presets: ['sensenova-6.8-flash-lite'], models: [{ id: 'sensenova-6.8-flash-lite', name: 'SenseNova 6.8 Flash Lite' }]
  },
  { id: 'custom', name: '自定义', baseUrl: '', model: '', noKey: false, hint: '任意兼容 OpenAI Chat Completions 的地址与模型', presets: [], models: [] }
];

function $(selector, root) { return (root || document).querySelector(selector); }
function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }

/* ===== Toast ===== */
function toast(message, type, ms) {
  const box = $('#toasts');
  if (!box) return;
  while (box.children.length >= 4) box.removeChild(box.firstChild);
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'info');
  el.innerHTML = '<span class="toast-dot"></span><div class="toast-msg">' + esc(message) + '</div>';
  box.appendChild(el);
  const life = ms || (type === 'error' ? 4200 : 3000);
  setTimeout(function () {
    el.classList.add('out');
    setTimeout(function () { try { el.remove(); } catch (_) { /* 已移除 */ } }, 180);
  }, life);
}

/* ===== 弹窗 ===== */
function openModal(innerHTML, opts) {
  opts = opts || {};
  const layer = $('#modalLayer');
  layer.hidden = false;
  layer.innerHTML = '<div class="overlay"><div class="modal-wrap">' + innerHTML + '</div></div>';
  const overlay = layer.firstElementChild;
  let closed = false;
  const onKey = function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  function close() {
    if (closed) return;
    closed = true;
    layer.hidden = true;
    layer.innerHTML = '';
    document.removeEventListener('keydown', onKey);
    if (opts.onClose) opts.onClose();
  }
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', function (e) {
    if (e.target === overlay) close();
  });
  $$('[data-modal-close]', layer).forEach(function (btn) {
    btn.addEventListener('click', close);
  });
  return { root: layer, close: close, overlay: overlay };
}

function askConfirm(options) {
  const cfg = options || {};
  return new Promise(function (resolve) {
    let done = false;
    const finish = function (value) {
      if (done) return;
      done = true;
      ctl.close();
      resolve(value);
    };
    const ctl = openModal(
      '<div class="modal ' + (cfg.danger ? 'danger' : '') + '">'
      + '<h3>' + (cfg.danger ? '<span class="modal-seal">!</span>' : '') + esc(cfg.title || '请确认') + '</h3>'
      + '<p>' + esc(cfg.message || '') + '</p>'
      + '<div class="modal-actions">'
      + '<button class="btn ghost" type="button" data-cancel>' + esc(cfg.cancelText || '取消') + '</button>'
      + '<button class="btn ' + (cfg.danger ? 'primary danger' : 'primary') + '" type="button" data-confirm>' + esc(cfg.confirmText || '确定') + '</button>'
      + '</div></div>',
      { onClose: function () { if (!done) { done = true; resolve(false); } } }
    );
    ctl.root.querySelector('[data-cancel]').addEventListener('click', function () { finish(false); });
    ctl.root.querySelector('[data-confirm]').addEventListener('click', function () { finish(true); });
  });
}

/* ===== AI 辅助 ===== */
function aiProviderById(id) {
  return (state.ai.providers || []).find(function (p) { return p.id === id; }) || null;
}

function aiIsReady() {
  return Boolean(state.ai.enabled && state.ai.ready);
}

function aiModelShort() {
  const provider = aiProviderById(state.ai.provider);
  const models = provider && Array.isArray(provider.models) ? provider.models : [];
  const hit = models.find(function (m) { return m.id === state.ai.model; });
  let label = String((hit && hit.name) || state.ai.model || '').split('·')[0].trim();
  if (label.length > 16) label = label.slice(0, 15) + '…';
  return label;
}

function applyAiConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  const ai = state.ai;
  ai.enabled = cfg.enabled !== false;
  ai.provider = cfg.provider || ai.provider || 'kilo';
  ai.providerName = cfg.providerName || '';
  ai.baseUrl = cfg.baseUrl || '';
  ai.model = cfg.model || '';
  ai.hasKey = !!cfg.hasKey;
  ai.noKey = !!cfg.noKey;
  ai.ready = !!cfg.ready;
  ai.readyError = cfg.readyError || '';
  ai.presets = Array.isArray(cfg.presets) ? cfg.presets : [];
  ai.hint = cfg.hint || '';
  ai.keyUrl = cfg.keyUrl || '';
  if (Array.isArray(cfg.providers) && cfg.providers.length) ai.providers = cfg.providers;
  const optAi = $('#optAi');
  if (optAi) {
    optAi.checked = ai.enabled && ai.ready;
    state.aiEnabled = optAi.checked;
  }
  renderAiEntry();
}

async function loadAiConfig(showToast) {
  if (typeof api.aiConfig !== 'function') {
    state.ai.providers = AI_FALLBACK_PROVIDERS;
    renderAiEntry();
    return;
  }
  try {
    const cfg = await api.aiConfig();
    applyAiConfig(cfg);
  } catch (e) {
    if (showToast) toast(e.message || '读取 AI 设置失败', 'error');
  }
}

function renderAiEntry() {
  const btn = $('#aiEntry');
  if (!btn) return;
  const label = $('#aiEntryLabel');
  const ai = state.ai;
  btn.classList.remove('ready', 'off');
  if (!ai.enabled) {
    btn.classList.add('off');
    btn.title = 'AI 辅助已关闭，点击设置';
    if (label) label.textContent = 'AI 已关闭';
  } else if (ai.ready) {
    const shortName = aiModelShort() || ai.providerName || '已就绪';
    btn.classList.add('ready');
    btn.title = 'AI 设置 · ' + (ai.providerName || '已就绪') + (ai.model ? ' · ' + ai.model : '');
    if (label) label.textContent = 'AI · ' + shortName;
  } else {
    btn.title = 'AI 未配置' + (ai.readyError ? '：' + ai.readyError : '');
    if (label) label.textContent = 'AI 未配置';
  }
}

function aiProviderCardsHTML(list, current) {
  return list.map(function (p) {
    return '<button class="ai-provider ' + (p.id === current ? 'active' : '') + '" type="button" data-ai-provider="' + esc(p.id) + '" aria-pressed="' + (p.id === current) + '">'
      + '<span>' + esc(p.name) + '</span>'
      + (p.noKey ? '<span class="ai-pill">免密钥</span>' : '')
      + '</button>';
  }).join('');
}

function openAiSettings(options) {
  const opts = options || {};
  const ai = state.ai;
  const providers = (Array.isArray(ai.providers) && ai.providers.length ? ai.providers : AI_FALLBACK_PROVIDERS)
    .map(function (p) {
      return Object.assign({}, p, {
        noKey: !!p.noKey,
        presets: Array.isArray(p.presets) ? p.presets.slice() : [],
        models: Array.isArray(p.models) ? p.models.slice() : []
      });
    });
  const draft = {
    enabled: ai.enabled !== false,
    provider: ai.provider || providers[0].id,
    baseUrl: ai.baseUrl || '',
    model: ai.model || '',
    key: ''
  };
  function currentProvider() {
    return providers.find(function (p) { return p.id === draft.provider; }) || providers[0];
  }
  const noticeText = ai.ready ? '' : (ai.readyError || 'AI 未配置，请先选择供应商并填写模型。');
  const modal = openModal(
    '<div class="modal ai-modal">'
    + '<div class="res-head"><span class="res-seal">AI</span><div>'
    + '<h3>AI 辅助解析</h3><p>规则解析后补全题干、选项、答案与解析；密钥只保存在本机。</p></div></div>'
    + (noticeText ? '<div class="ai-notice" id="aiModalNotice">' + esc(noticeText) + '</div>' : '')
    + '<div class="ai-form">'
    + '<label class="switch ai-switch"><input type="checkbox" id="aiEnabled"' + (draft.enabled ? ' checked' : '') + '><span class="track"></span>启用 AI 辅助</label>'
    + '<div class="ai-field"><label>供应商</label><div class="ai-provider-grid" id="aiProviderGrid">'
    + aiProviderCardsHTML(providers, draft.provider)
    + '</div></div>'
    + '<div class="ai-grid2">'
    + '<div class="ai-field"><label for="aiBase">接口地址</label><input id="aiBase" class="ai-input" spellcheck="false" value="' + esc(draft.baseUrl) + '" placeholder="https://..."></div>'
    + '<div class="ai-field"><label for="aiModel">模型</label><input id="aiModel" class="ai-input" list="aiModelList" spellcheck="false" value="' + esc(draft.model) + '" placeholder="model-name"><datalist id="aiModelList"></datalist></div>'
    + '</div>'
    + '<div class="ai-field" id="aiKeyField"><label for="aiKey">API Key</label>'
    + '<div class="ai-key-row" id="aiKeyRow"><input id="aiKey" class="ai-input" type="password" autocomplete="off" spellcheck="false" placeholder="粘贴 API Key">'
    + '<button class="btn ghost sm" type="button" data-ai-clear>清除</button></div>'
    + '<div class="ai-key-state" id="aiKeyState"></div></div>'
    + '<div class="ai-field"><div class="ai-test-row"><button class="btn sm" type="button" data-ai-test>测试连接</button>'
    + '<span class="ai-test-text" id="aiTestText" aria-live="polite"></span></div></div>'
    + '<div class="ai-hint" id="aiProviderHint"></div>'
    + '</div>'
    + '<div class="modal-actions"><button class="btn ghost" type="button" data-modal-close>取消</button>'
    + '<button class="btn primary" type="button" data-ai-save>保存</button></div>'
    + '</div>',
    {
      onClose: function () {
        if (aiIsReady() && typeof opts.onReady === 'function') opts.onReady();
      }
    }
  );

  const enabledInput = modal.root.querySelector('#aiEnabled');
  const baseInput = modal.root.querySelector('#aiBase');
  const modelInput = modal.root.querySelector('#aiModel');
  const keyInput = modal.root.querySelector('#aiKey');
  const keyRow = modal.root.querySelector('#aiKeyRow');
  const keyState = modal.root.querySelector('#aiKeyState');
  const datalist = modal.root.querySelector('#aiModelList');
  const hintEl = modal.root.querySelector('#aiProviderHint');
  const testText = modal.root.querySelector('#aiTestText');
  const testBtn = modal.root.querySelector('[data-ai-test]');
  const saveBtn = modal.root.querySelector('[data-ai-save]');
  const clearBtn = modal.root.querySelector('[data-ai-clear]');

  function fillPane(reset) {
    const p = currentProvider();
    draft.provider = p.id;
    if (reset) {
      draft.baseUrl = p.baseUrl || '';
      draft.model = p.model || '';
      draft.key = '';
      if (keyInput) keyInput.value = '';
    }
    if (baseInput) baseInput.value = draft.baseUrl || '';
    if (modelInput) modelInput.value = draft.model || '';
    if (datalist) {
      datalist.innerHTML = (p.presets || []).map(function (value) {
        return '<option value="' + esc(value) + '"></option>';
      }).join('');
    }
    modal.root.querySelectorAll('[data-ai-provider]').forEach(function (btn) {
      const on = btn.dataset.aiProvider === p.id;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const keyless = !!p.noKey;
    const saved = p.id === state.ai.provider && state.ai.hasKey;
    if (keyRow) keyRow.hidden = keyless;
    if (keyState) {
      keyState.classList.toggle('saved', !keyless && saved);
      keyState.textContent = keyless
        ? '无需密钥，可直接使用'
        : (saved ? '已保存，留空则不修改' : '尚未添加 API Key');
    }
    if (clearBtn) {
      clearBtn.hidden = keyless;
      clearBtn.disabled = !saved;
    }
    if (hintEl) hintEl.textContent = p.hint || '';
  }

  modal.root.querySelectorAll('[data-ai-provider]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (draft.provider === btn.dataset.aiProvider) return;
      draft.provider = btn.dataset.aiProvider;
      fillPane(true);
    });
  });
  if (enabledInput) enabledInput.addEventListener('change', function () { draft.enabled = enabledInput.checked; });
  if (baseInput) baseInput.addEventListener('input', function () { draft.baseUrl = baseInput.value; });
  if (modelInput) modelInput.addEventListener('input', function () { draft.model = modelInput.value; });
  if (keyInput) keyInput.addEventListener('input', function () { draft.key = keyInput.value; });

  async function saveDraft() {
    if (typeof api.aiSaveConfig !== 'function') throw new Error('当前版本不支持 AI 设置，请更新题库工坊');
    const payload = {
      enabled: draft.enabled,
      provider: draft.provider,
      baseUrl: String(draft.baseUrl || '').trim(),
      model: String(draft.model || '').trim()
    };
    const res = await api.aiSaveConfig(payload);
    if (!res || res.ok === false) throw new Error((res && res.error) || '保存 AI 配置失败');
    applyAiConfig(res);
    const provider = currentProvider();
    const key = String(draft.key || '').trim();
    if (key && !provider.noKey && typeof api.aiSaveKey === 'function') {
      const keyRes = await api.aiSaveKey(key, provider.id);
      if (!keyRes || keyRes.ok === false) throw new Error((keyRes && keyRes.error) || '保存 API Key 失败');
      applyAiConfig(keyRes);
      draft.key = '';
      if (keyInput) keyInput.value = '';
    }
    const notice = modal.root.querySelector('#aiModalNotice');
    if (notice && aiIsReady()) notice.hidden = true;
    return res;
  }

  if (testBtn) {
    testBtn.addEventListener('click', async function () {
      if (state.aiTesting) return;
      if (typeof api.aiTest !== 'function') {
        if (testText) { testText.className = 'ai-test-text bad'; testText.textContent = '当前版本不支持测试连接'; }
        return;
      }
      state.aiTesting = true;
      setBtnBusy(testBtn, true, '测试中…');
      if (testText) { testText.className = 'ai-test-text'; testText.textContent = '正在连接…'; }
      try {
        await saveDraft();
        fillPane(false);
        const res = await api.aiTest();
        if (res && res.ok) {
          const seconds = (Number(res.latencyMs || 0) / 1000).toFixed(1);
          if (testText) {
            testText.className = 'ai-test-text ok';
            testText.textContent = '连接正常 · ' + seconds + ' 秒 · ' + (res.model || state.ai.model || '模型');
          }
        } else if (testText) {
          testText.className = 'ai-test-text bad';
          testText.textContent = (res && res.error) || '连接失败，请检查接口地址与密钥';
        }
      } catch (e) {
        if (testText) { testText.className = 'ai-test-text bad'; testText.textContent = e.message || '测试失败，请检查配置'; }
      } finally {
        state.aiTesting = false;
        setBtnBusy(testBtn, false);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', async function () {
      if (typeof api.aiClearKey !== 'function') return;
      setBtnBusy(clearBtn, true, '清除中…');
      try {
        const res = await api.aiClearKey();
        if (!res || res.ok === false) throw new Error((res && res.error) || '清除 API Key 失败');
        applyAiConfig(res);
        draft.key = '';
        if (keyInput) keyInput.value = '';
        fillPane(false);
        toast('已清除 API Key', 'success');
      } catch (e) {
        toast(e.message || '清除 API Key 失败', 'error');
      } finally {
        setBtnBusy(clearBtn, false);
      }
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', async function () {
      if (state.aiSaving) return;
      state.aiSaving = true;
      setBtnBusy(saveBtn, true, '保存中…');
      try {
        await saveDraft();
        modal.close();
        renderAiEntry();
        toast('已保存 AI 设置', 'success');
      } catch (e) {
        if (testText) { testText.className = 'ai-test-text bad'; testText.textContent = e.message || '保存失败'; }
        toast(e.message || '保存 AI 设置失败', 'error');
      } finally {
        state.aiSaving = false;
        setBtnBusy(saveBtn, false);
      }
    });
  }

  fillPane(false);
  if (enabledInput) setTimeout(function () { enabledInput.focus(); }, 40);
}

async function restoreWithAi() {
  if (state.aiBusy) return;
  if (!aiIsReady()) {
    openAiSettings({
      onReady: function () { if (aiIsReady()) restoreWithAi(); }
    });
    return;
  }
  const last = state.lastParse;
  if (!last || !String(last.aiText || '').trim()) {
    toast('没有可还原的原文，请重新解析文档', 'error');
    return;
  }
  if (typeof api.aiEnhance !== 'function') {
    toast('当前版本不支持 AI 还原', 'error');
    return;
  }
  const btn = document.querySelector('#content [data-act="ai-restore"]');
  setBtnBusy(btn, true, 'AI 还原中…');
  state.aiBusy = true;
  state.aiWarning = '';
  try {
    const res = await api.aiEnhance({
      questions: [],
      rawText: last.aiText,
      title: last.aiTitle || '',
      subject: state.subject
    });
    if (!res || res.ok === false) throw new Error((res && res.error) || 'AI 还原失败');
    const list = normalizeQuestions(res.questions);
    if (!list.length) throw new Error('AI 没有还原出题目，请检查原文是否包含题干');
    state.questions = list;
    state.emptyReason = '';
    state.selected = new Set();
    state.undo = null;
    state.validation = {};
    state.parseWarnings = [];
    state.search = '';
    state.kindFilter = 'all';
    state.exported = false;
    state.lastExport = null;
    state.view = 'edit';
    updateViewTabs();
    renderMain();
    const n = Number(res.added || res.filled || list.length || 0);
    toast('AI 还原 ' + n + ' 题，请核对', 'success');
    if (res.message) toast(res.message, 'info');
  } catch (e) {
    state.aiWarning = 'AI 还原失败：' + (e.message || '请求异常') + '，可稍后重试';
    renderEditView();
    toast(e.message || 'AI 还原失败', 'error');
  } finally {
    state.aiBusy = false;
    const live = document.querySelector('#content [data-act="ai-restore"]');
    setBtnBusy(live, false);
    updateParseUI();
  }
}

/* ===== 侧栏渲染 ===== */
function renderDir() {
  const select = $('#dirSelect');
  if (!select) return;
  const dirs = state.dirs || [];
  select.innerHTML = dirs.length
    ? dirs.map(function (d) {
      return '<option value="' + esc(d.dir) + '">' + esc(shortPath(d.dir, 38)) + '</option>';
    }).join('')
    : '<option value="">未检测到题库目录</option>';
  select.value = state.bankDir || (dirs[0] ? dirs[0].dir : '');

  const path = $('#dirPath');
  const badge = $('#dirBadge');
  const list = $('#dirSubjects');
  if (!path || !badge || !list) return;

  if (!state.bankDir) {
    path.textContent = '尚未检测到题库目录';
    path.title = '';
    badge.textContent = '未检测';
    list.innerHTML = '<div class="side-empty">选择包含十科学科文件夹的题库目录，导出时会自动创建学科子目录。</div>';
    return;
  }

  path.textContent = state.bankDir;
  path.title = state.bankDir;
  const scan = state.bankScan || { subjects: [], hasManifest: false };
  const rows = (scan.subjects || []).filter(function (s) { return s.hasBank; });
  badge.textContent = rows.length ? '已识别 ' + rows.length + ' 科' : '暂无题库';

  if (!rows.length) {
    list.innerHTML = '<div class="side-empty">此目录还没有 bank.json，导出时会自动创建。</div>';
  } else {
    list.innerHTML = rows.map(function (s) {
      return '<div class="ds-row"><span class="ds-name">' + esc(s.label) + '</span>'
        + '<span class="ds-count">' + s.judge + ' 判断 / ' + s.choice + ' 选择</span></div>';
    }).join('');
  }
  list.innerHTML += '<div class="ds-foot"><span class="dot ' + (scan.hasManifest ? 'on' : '') + '"></span>'
    + (scan.hasManifest ? 'manifest.json 已生成' : '未生成 manifest.json') + '</div>';
}

function renderSubject() {
  const grid = $('#subjectGrid');
  if (!grid) return;
  const counts = {};
  ((state.bankScan && state.bankScan.subjects) || []).forEach(function (s) { counts[s.id] = s; });

  grid.innerHTML = SUBJECTS.map(function (s) {
    const active = s.id === state.subject;
    const row = counts[s.id];
    return '<button class="subject-chip ' + (active ? 'active' : '') + '" type="button" data-subject="' + s.id + '"'
      + ' aria-pressed="' + active + '">' + esc(s.label) + (row && row.hasBank ? '<i class="subject-dot"></i>' : '') + '</button>';
  }).join('');

  const subject = SUBJECTS.find(function (s) { return s.id === state.subject; }) || SUBJECTS[1];
  const row = counts[state.subject];
  const meta = $('#subjectMeta');
  if (!meta) return;
  if (row && row.hasBank) {
    meta.innerHTML = '<b>' + esc(subject.label) + '</b> · ' + row.judge + ' 判断 / ' + row.choice + ' 选择'
      + '<span class="meta-sub">版本 ' + esc(row.version || '未标注') + (row.updatedAt ? ' · 更新于 ' + esc(row.updatedAt) : '') + '</span>';
  } else {
    meta.innerHTML = '<b>' + esc(subject.label) + '</b> · 暂无题库<span class="meta-sub">解析后导出会创建 bank.json</span>';
  }
}

function renderImport() {
  $$('.imp-tab').forEach(function (btn) {
    const on = btn.dataset.imptab === state.importTab;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
  });
  const filePanel = $('#impFilePanel');
  const textPanel = $('#impTextPanel');
  if (filePanel) filePanel.hidden = state.importTab !== 'file';
  if (textPanel) textPanel.hidden = state.importTab !== 'text';

  const dz = $('#dropzone');
  const chip = $('#fileChip');
  if (!dz || !chip) return;
  if (state.importFile) {
    dz.hidden = true;
    chip.hidden = false;
    const ext = String(state.importFile.ext || '').replace('.', '').toUpperCase();
    chip.innerHTML = '<span class="doc-ico sm"></span>'
      + '<div class="file-meta"><b title="' + esc(state.importFile.name) + '">' + esc(state.importFile.name) + '</b>'
      + '<small>' + esc(ext || '文档') + ' · 点击更换文件</small></div>'
      + '<button class="icon-btn" type="button" data-file-clear title="移除文件">×</button>';
  } else {
    dz.hidden = false;
    chip.hidden = true;
    chip.innerHTML = '';
  }
}

function renderOptions() {
  const mode = $('#optMode');
  const type = $('#optType');
  const level = $('#optLevel');
  if (mode) mode.value = state.options.mode;
  if (type) type.value = state.options.defaultType;
  if (level) level.value = String(state.options.defaultLevel);
}

function updateParseUI() {
  const btn = $('#btnParse');
  const steps = $('#parseSteps');
  if (!btn) return;
  const label = btn.querySelector('span');
  const kbd = btn.querySelector('kbd');
  btn.disabled = state.parsing;
  btn.classList.toggle('is-loading', state.parsing);
  if (kbd) kbd.hidden = state.parsing;
  if (label) label.textContent = state.aiBusy ? 'AI 正在补全题目…' : (state.parsing ? '解析中…' : '开始解析');
  if (steps) {
    steps.hidden = !state.parsing;
    $$('span', steps).forEach(function (el) {
      const n = Number(el.dataset.step);
      el.classList.toggle('active', n === state.parseStep);
      el.classList.toggle('done', n < state.parseStep);
      if (n === 2 && state.parsing) el.textContent = state.aiBusy ? 'AI 补全题目' : '匹配答案';
    });
  }
}

function setParseStep(step) {
  state.parseStep = step;
  const steps = $('#parseSteps');
  if (!steps) return;
  $$('span', steps).forEach(function (el) {
    const n = Number(el.dataset.step);
    el.classList.toggle('active', n === step);
    el.classList.toggle('done', n < step);
  });
}

/* ===== 统计 ===== */
function parseWarningsOf(q) {
  return (Array.isArray(q.warnings) ? q.warnings : []).filter(function (w) {
    return typeof w === 'string' && w.trim();
  });
}

function isPlaceholderText(value) {
  return /^（解析待补充|^（知识点提示待补充/.test(String(value || '').trim());
}

function missingWarningsOf(q) {
  const list = [];
  if (q.answer === null || q.answer === undefined || q.answer === '') list.push('未识别答案');
  if (q.kind === 'choice') {
    const options = Array.isArray(q.options) ? q.options : [];
    if (options.length !== 4 || options.some(function (x) { return !String(x || '').trim(); })) list.push('选项不足 4 个');
  }
  if (String(q.why || '').trim().length < 5 || isPlaceholderText(q.why)) list.push('解析待补充');
  if (String(q.hint || '').trim().length < 3 || isPlaceholderText(q.hint)) list.push('提示待补充');
  return list;
}

function hasMissing(q) { return missingWarningsOf(q).length > 0; }

function hasIssues(q) {
  if ((state.validation[q.uid] || []).length) return true;
  if (hasMissing(q)) return true;
  return parseWarningsOf(q).length > 0;
}

function computeStats() {
  const qs = state.questions;
  return {
    total: qs.length,
    judge: qs.filter(function (q) { return q.kind === 'judge'; }).length,
    choice: qs.filter(function (q) { return q.kind === 'choice'; }).length,
    images: qs.filter(function (q) { return q.images && q.images.length; }).length,
    pending: qs.filter(function (q) { return hasMissing(q) || (state.validation[q.uid] || []).length > 0; }).length,
    issues: qs.filter(hasIssues).length
  };
}

function renderStats() {
  const el = $('#stats');
  if (!el) return;
  const previewData = state.view === 'preview' && state.preview.data && state.preview.data.exists
    ? state.preview.data : null;
  if (previewData) {
    const ps = previewData.stats || { judge: 0, choice: 0, total: 0, withImage: 0 };
    const invalid = previewData.validation && Array.isArray(previewData.validation.errors)
      ? previewData.validation.errors.length : 0;
    el.innerHTML = '<span class="stat">共 <b>' + Number(ps.total || 0) + '</b> 题</span>'
      + '<span class="stat">判断 <b>' + Number(ps.judge || 0) + '</b></span>'
      + '<span class="stat">选择 <b>' + Number(ps.choice || 0) + '</b></span>'
      + '<span class="stat ' + (ps.withImage ? 'gold' : '') + '">配图 <b>' + Number(ps.withImage || 0) + '</b></span>'
      + '<span class="stat ' + (invalid ? 'warn' : '') + '">' + (invalid ? '问题 <b>' + invalid + '</b>' : '校验 通过') + '</span>';
    return;
  }
  const s = computeStats();
  el.innerHTML = '<span class="stat">共 <b>' + s.total + '</b> 题</span>'
    + '<span class="stat">判断 <b>' + s.judge + '</b></span>'
    + '<span class="stat">选择 <b>' + s.choice + '</b></span>'
    + '<span class="stat ' + (s.pending ? 'warn' : '') + '">待补 <b>' + s.pending + '</b></span>'
    + '<span class="stat ' + (s.images ? 'gold' : '') + '">配图 <b>' + s.images + '</b></span>';
}

/* ===== 空状态 ===== */
function emptyStateHTML() {
  return '<div class="empty">'
    + '<div class="paper-stack" aria-hidden="true">'
    + '<span class="stack-sheet s3"></span><span class="stack-sheet s2"></span>'
    + '<span class="stack-sheet s1"><span class="rules"></span><b class="stamp">题</b></span>'
    + '</div>'
    + '<h2 class="empty-title">把 Word、PDF 或一段文字，整理成可用题库</h2>'
    + '<p class="empty-desc">解析后逐题校对题干、选项与解析，导出为 bank.json，知识百宝箱会自动读取。</p>'
    + '<ol class="empty-steps">'
    + '<li class="empty-step"><b>1</b>选择文档或粘贴题目</li>'
    + '<li class="empty-step"><b>2</b>校对题干与答案</li>'
    + '<li class="empty-step"><b>3</b>校验并导出题库</li>'
    + '</ol>'
    + '<div class="empty-actions"><button class="btn primary" type="button" data-act="pick-file">选择文档</button>'
    + '<button class="btn ghost" type="button" data-act="open-text">粘贴文本</button></div>'
    + '<div class="hint">支持 docx / pdf / txt / md，单次建议不超过 100 题。</div>'
    + '</div>';
}

function answerOnlyStateHTML() {
  const hintText = aiIsReady()
    ? 'AI 已就绪，可直接还原题干、选项与答案。'
    : '需要先在 AI 设置里配置模型；Kilo 免费池无需密钥。';
  const warn = state.aiWarning
    ? '<div class="ai-warn">' + esc(state.aiWarning) + '</div>'
    : '';
  return '<div class="empty ai-empty">'
    + '<div class="ai-seal" aria-hidden="true">AI</div>'
    + '<h2 class="empty-title">只识别到答案和解析，没有题干</h2>'
    + '<p class="empty-desc">文档里可能只有答案页，或题干是图片没有文本层。可以让模型根据原文还原题目。</p>'
    + '<div class="empty-actions"><button class="btn primary" type="button" data-act="ai-restore">用 AI 还原题目</button>'
    + '<button class="btn ghost" type="button" data-act="pick-file">选择文档</button></div>'
    + '<div class="hint">' + esc(hintText) + '</div>'
    + warn
    + '</div>';
}

/* ===== 题目卡片 ===== */
function fieldMsg(uid, field) {
  const errs = state.validation[uid] || [];
  const hit = errs.find(function (e) { return e.field === field; });
  return hit ? hit.message : '';
}

function renderImageZone(q) {
  const errImg = fieldMsg(q.uid, 'img');
  const images = Array.isArray(q.images) ? q.images : [];
  const count = images.length;
  const errHTML = errImg ? '<div class="field-err" data-err-for="img">' + esc(errImg) + '</div>' : '';
  const grid = count
    ? '<div class="fig-grid">' + images.map(function (img, i) {
      return '<div class="fig-thumb">'
        + '<img src="' + esc(img.dataUrl) + '" alt="题目配图 ' + (i + 1) + '">'
        + '<div class="fig-meta"><b title="' + esc(img.name || '题目配图') + '">' + esc(img.name || '题目配图') + '</b>'
        + '<small>' + esc(fmtBytes(img.size)) + ' · 第 ' + (i + 1) + ' / ' + count + ' 张</small>'
        + '<div class="fig-tools"><button type="button" data-act="replace-img" data-index="' + i + '">替换配图</button>'
        + '<button type="button" class="danger" data-act="remove-img" data-index="' + i + '">删除配图</button></div>'
        + '</div></div>';
    }).join('') + '</div>'
    : '';
  const add = '<button class="fig-add" type="button" data-act="add-img"' + (count >= 30 ? ' disabled' : '') + '>'
    + '<span class="plus">＋</span><b>' + (count ? '继续添加配图' : '添加配图') + '</b></button>';
  const hint = '<div class="fig-count">已添加 ' + count + ' 张 · 每条题目最多 30 张配图，单张 ≤ 3 MB</div>';
  return '<div class="figure-zone" data-err-target="img">'
    + grid + '<div class="fig-foot">' + add + hint + '</div>'
    + errHTML + '</div>';
}

function renderJudgeAnswer(q) {
  const errA = fieldMsg(q.uid, 'a');
  return '<div class="answer-wrap" data-err-target="a">'
    + '<div class="field-label">正确答案</div>'
    + '<div class="answer-line"><div class="judge-answers">'
    + '<button class="answer-btn ' + (q.answer === true ? 'active' : '') + '" type="button" data-act="answer-bool" data-val="true">'
    + '<span class="mark"></span>正确</button>'
    + '<button class="answer-btn ' + (q.answer === false ? 'active' : '') + '" type="button" data-act="answer-bool" data-val="false">'
    + '<span class="mark"></span>错误</button>'
    + '</div>' + (q.answerRaw ? '<span class="answer-raw">原文答案：' + esc(q.answerRaw) + '</span>' : '') + '</div>'
    + (errA ? '<div class="field-err" data-err-for="a">' + esc(errA) + '</div>' : '')
    + '</div>';
}

function renderChoiceAnswer(q) {
  const options = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
  while (options.length < 4) options.push('');
  const errO = fieldMsg(q.uid, 'o');
  const errA = fieldMsg(q.uid, 'a');
  const rows = options.map(function (text, i) {
    const letter = 'ABCD'[i];
    return '<div class="opt-row ' + (Number(q.answer) === i ? 'is-correct' : '') + '" data-opt-row="' + i + '">'
      + '<label class="opt-pick"><input type="radio" name="ans-' + esc(q.uid) + '" value="' + i + '" data-act="answer-index" '
      + (Number(q.answer) === i ? 'checked' : '') + '><span class="letter">' + letter + '</span></label>'
      + '<input class="opt-input" type="text" data-field="option" data-index="' + i + '" value="' + esc(text) + '" placeholder="选项 ' + letter + '">'
      + '</div>';
  }).join('');
  return '<div class="answer-wrap" data-err-target="a">'
    + '<div class="field-label">选项与正确答案</div>'
    + '<div class="options ' + (errO ? 'is-error' : '') + '" data-err-target="o">' + rows + '</div>'
    + (errO ? '<div class="field-err" data-err-for="o">' + esc(errO) + '</div>' : '')
    + (errA ? '<div class="field-err" data-err-for="a">' + esc(errA) + '</div>' : '')
    + '</div>';
}

function questionCardHTML(q, index) {
  const errs = state.validation[q.uid] || [];
  const selected = state.selected.has(q.uid);
  const errQ = fieldMsg(q.uid, 'q');
  const errWhy = fieldMsg(q.uid, 'why');
  const errH = fieldMsg(q.uid, 'h');
  const errLv = fieldMsg(q.uid, 'lv');
  const parseWarnings = parseWarningsOf(q);
  const missing = missingWarningsOf(q);

  const head = '<header class="qhead">'
    + '<div class="qhead-left">'
    + '<label class="qpick" title="选择第 ' + index + ' 题">'
    + '<input type="checkbox" data-act="select-one" ' + (selected ? 'checked' : '') + ' aria-label="选择第 ' + index + ' 题">'
    + '<span class="qpick-box" aria-hidden="true"></span></label>'
    + '<span class="qindex">' + String(index).padStart(2, '0') + '</span>'
    + '<div class="kind-seg" role="group" aria-label="题型">'
    + '<button class="kind-btn ' + (q.kind === 'judge' ? 'active' : '') + '" type="button" data-act="kind" data-kind="judge" aria-pressed="' + (q.kind === 'judge') + '">判断题</button>'
    + '<button class="kind-btn ' + (q.kind === 'choice' ? 'active' : '') + '" type="button" data-act="kind" data-kind="choice" aria-pressed="' + (q.kind === 'choice') + '">选择题</button>'
    + '</div>'
    + '<span class="qno">第 ' + index + ' 题</span>'
    + (q.aiFilled ? '<span class="ai-tag" title="AI 生成或补全，请核对">AI</span>' : '')
    + (errs.length ? '<span class="chip red">待修正</span>' : '')
    + '</div>'
    + '<div class="qhead-right">'
    + '<div class="level-seg" data-err-target="lv"><span class="seg-label">难度</span>'
    + [1, 2, 3].map(function (lv) {
      return '<button class="level-btn ' + (Number(q.level) === lv ? 'active' : '') + '" type="button" data-act="level" data-level="' + lv + '" aria-pressed="' + (Number(q.level) === lv) + '">' + LEVEL_LABEL[lv] + '</button>';
    }).join('')
    + '</div>'
    + '<button class="icon-btn" type="button" data-act="delete" title="删除题目" aria-label="删除第 ' + index + ' 题">×</button>'
    + '</div></header>';

  const stem = '<div class="field"><div class="field-label">题干</div>'
    + '<textarea class="ta stem autogrow ' + (errQ ? 'is-error' : '') + '" data-field="q" rows="2" spellcheck="false" placeholder="输入题干，建议 4–300 字">' + esc(q.q) + '</textarea>'
    + (errQ ? '<div class="field-err" data-err-for="q">' + esc(errQ) + '</div>' : '')
    + '</div>';

  const twoCol = '<div class="two-col">'
    + '<div class="field"><div class="field-label">解析</div>'
    + '<textarea class="ta autogrow ' + (errWhy ? 'is-error' : '') + '" data-field="why" rows="2" spellcheck="false" placeholder="说明答案依据与易错点（至少 5 字）">' + esc(q.why) + '</textarea>'
    + (errWhy ? '<div class="field-err" data-err-for="why">' + esc(errWhy) + '</div>' : '') + '</div>'
    + '<div class="field"><div class="field-label">知识点提示</div>'
    + '<textarea class="ta autogrow ' + (errH ? 'is-error' : '') + '" data-field="hint" rows="2" spellcheck="false" placeholder="指出考查的考点（至少 3 字）">' + esc(q.hint) + '</textarea>'
    + (errH ? '<div class="field-err" data-err-for="h">' + esc(errH) + '</div>' : '') + '</div>'
    + '</div>';

  const chips = parseWarnings.map(function (w) { return '<span class="chip gold">' + esc(w) + '</span>'; }).join('')
    + missing.map(function (w) { return '<span class="chip red">' + esc(w) + '</span>'; }).join('');
  const warnRow = chips ? '<div class="warn-row">' + chips + '</div>' : '';

  return '<article class="qcard ' + (errs.length ? 'has-error' : '') + (selected ? ' is-selected' : '') + '" data-uid="' + esc(q.uid) + '">'
    + head
    + (errLv ? '<div class="field-err" data-err-for="lv">' + esc(errLv) + '</div>' : '')
    + '<div class="qbody">'
    + renderImageZone(q)
    + stem
    + (q.kind === 'choice' ? renderChoiceAnswer(q) : renderJudgeAnswer(q))
    + twoCol
    + warnRow
    + '</div></article>';
}

/* ===== 校对视图 ===== */
function filterBarHTML(stats) {
  const active = function (key) { return state.kindFilter === key ? 'active' : ''; };
  return '<div class="filterbar">'
    + '<div class="search-box">'
    + '<svg class="search-ic" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.2 10.2L14 14" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>'
    + '<input id="searchInput" value="' + esc(state.search) + '" placeholder="搜索题干、选项或解析" spellcheck="false">'
    + (state.search ? '<button class="search-clear" type="button" data-act="clear-search" title="清除搜索">×</button>' : '')
    + '</div>'
    + '<button class="fchip ' + active('all') + '" data-filter="all" type="button">全部 <b data-count="all">' + stats.total + '</b></button>'
    + '<button class="fchip ' + active('judge') + '" data-filter="judge" type="button">判断题 <b data-count="judge">' + stats.judge + '</b></button>'
    + '<button class="fchip ' + active('choice') + '" data-filter="choice" type="button">选择题 <b data-count="choice">' + stats.choice + '</b></button>'
    + '<button class="fchip ' + active('issue') + '" data-filter="issue" type="button">有疑问 <b data-count="issue">' + stats.issues + '</b></button>'
    + '<div class="filter-right">'
    + '<div class="select-shell paper"><select id="batchLevel" class="select paper" aria-label="批量设置难度">'
    + '<option value="">批量难度</option><option value="1">基础</option><option value="2">中等</option><option value="3">难题</option>'
    + '</select></div>'
    + '<button class="btn ghost sm" type="button" data-act="fill-placeholders">补全提示与解析</button>'
    + '</div></div>'
    + '<div class="selbar" id="selbar">'
    + '<label class="pick-all"><input type="checkbox" id="selectAll"><span class="pick-box" aria-hidden="true"></span>'
    + '<span id="selAllLabel">全选当前 ' + getFiltered().length + ' 题</span></label>'
    + '<span class="sel-count' + (state.selected.size ? ' has' : '') + '" id="selCount">已选 ' + state.selected.size + ' 题</span>'
    + '<div class="bulk-acts" id="bulkActs">' + bulkActsHTML() + '</div>'
    + '</div>';
}

function getFiltered() {
  const kw = state.search.trim().toLowerCase();
  return state.questions.filter(function (q) {
    if (state.kindFilter === 'judge' && q.kind !== 'judge') return false;
    if (state.kindFilter === 'choice' && q.kind !== 'choice') return false;
    if (state.kindFilter === 'issue' && !hasIssues(q)) return false;
    if (kw) {
      const hay = [q.q, q.why, q.hint].concat(q.options || [], parseWarningsOf(q)).join(' ').toLowerCase();
      if (hay.indexOf(kw) < 0) return false;
    }
    return true;
  });
}

/* ===== 多选、批量与撤销 ===== */
function bulkActsHTML() {
  const n = state.selected.size;
  if (!n) return '<span class="bulk-hint">勾选题目后可批量删除或保留</span>';
  const rest = state.questions.length - n;
  const keepBtn = rest > 0
    ? '<button class="btn sm" type="button" data-act="keep-selected">仅保留所选</button>'
    : '<button class="btn sm" type="button" disabled title="所有题目都已选中">仅保留所选</button>';
  return '<button class="btn sm danger-ghost" type="button" data-act="delete-selected">删除所选（' + n + '）</button>'
    + keepBtn
    + (rest > 0 ? '<span class="bulk-hint">仅保留会删除未选中的 ' + rest + ' 题</span>' : '')
    + '<button class="btn ghost sm" type="button" data-act="clear-selection">取消选择</button>';
}

function updateSelectionUI() {
  if (!$('#selbar')) return;
  const visible = getFiltered();
  const visibleSelected = visible.filter(function (q) { return state.selected.has(q.uid); }).length;
  const all = $('#selectAll');
  if (all) {
    all.disabled = !visible.length;
    all.checked = visible.length > 0 && visibleSelected === visible.length;
    all.indeterminate = visibleSelected > 0 && visibleSelected < visible.length;
  }
  const label = $('#selAllLabel');
  if (label) label.textContent = '全选当前 ' + visible.length + ' 题';
  const count = $('#selCount');
  if (count) {
    count.textContent = '已选 ' + state.selected.size + ' 题';
    count.classList.toggle('has', state.selected.size > 0);
  }
  const acts = $('#bulkActs');
  if (acts) acts.innerHTML = bulkActsHTML();
}

function syncCardSelection() {
  $$('.qcard').forEach(function (card) {
    const on = state.selected.has(card.dataset.uid);
    card.classList.toggle('is-selected', on);
    const cb = card.querySelector('[data-act="select-one"]');
    if (cb) cb.checked = on;
  });
}

function selectAllVisible(on) {
  getFiltered().forEach(function (q) {
    if (on) state.selected.add(q.uid);
    else state.selected.delete(q.uid);
  });
  syncCardSelection();
  updateSelectionUI();
}

function toggleSelection(uid, on) {
  if (on) state.selected.add(uid);
  else state.selected.delete(uid);
  const card = document.querySelector('.qcard[data-uid="' + cssEscape(uid) + '"]');
  if (card) card.classList.toggle('is-selected', on);
  updateSelectionUI();
}

function clearSelection() {
  state.selected = new Set();
  syncCardSelection();
  updateSelectionUI();
}

function renderUndoBar() {
  const bar = $('#undoBar');
  if (!bar) return;
  const items = state.undo && state.undo.items ? state.undo.items : [];
  if (state.view !== 'edit' || !items.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  bar.hidden = false;
  bar.innerHTML = '<span>已删除 <b>' + items.length + '</b> 题</span>'
    + '<button class="undo-act" type="button" data-act="undo">撤销</button>'
    + '<button class="undo-close" type="button" data-act="undo-close" title="关闭撤销条" aria-label="关闭撤销条">×</button>';
}

function closeUndo() {
  state.undo = null;
  renderUndoBar();
}

function removeByUids(uids) {
  const set = uids instanceof Set ? new Set(uids) : new Set(uids || []);
  const removed = [];
  state.questions.forEach(function (q, i) {
    if (set.has(q.uid)) removed.push({ q: q, index: i });
  });
  if (!removed.length) return 0;
  state.questions = state.questions.filter(function (q) { return !set.has(q.uid); });
  removed.forEach(function (item) { delete state.validation[item.q.uid]; });
  state.undo = { items: removed };
  const keep = new Set();
  state.selected.forEach(function (uid) { if (!set.has(uid)) keep.add(uid); });
  state.selected = keep;
  return removed.length;
}

function deleteSelected() {
  if (!state.selected.size) return;
  const n = removeByUids(state.selected);
  if (!n) return;
  renderMain();
  updateSelectionUI();
  toast('已删除 ' + n + ' 题，可撤销', 'success');
}

function keepSelectedOnly() {
  if (!state.selected.size) return;
  const keep = new Set(state.selected);
  const drop = [];
  state.questions.forEach(function (q) { if (!keep.has(q.uid)) drop.push(q.uid); });
  if (!drop.length) {
    toast('所有题目都已选中，无需保留操作', 'info');
    return;
  }
  const n = removeByUids(drop);
  if (!n) return;
  state.selected = new Set();
  renderMain();
  updateSelectionUI();
  toast('已仅保留所选 ' + keep.size + ' 题，可撤销', 'success');
}

function undoDelete() {
  if (!state.undo || !state.undo.items.length) return;
  const items = state.undo.items.slice().sort(function (a, b) { return a.index - b.index; });
  const list = state.questions.slice();
  items.forEach(function (item) {
    const at = Math.max(0, Math.min(item.index, list.length));
    list.splice(at, 0, item.q);
  });
  state.questions = list;
  state.selected = new Set();
  state.undo = null;
  renderMain();
  updateSelectionUI();
  toast('已撤销删除', 'success');
}

function renderListHTML() {
  const stats = computeStats();
  const visible = getFiltered();
  let cards;
  if (!visible.length) {
    cards = '<div class="qlist-empty">没有符合条件的题目<button class="btn ghost sm" type="button" data-act="clear-filter">清除筛选</button></div>';
  } else {
    cards = visible.map(function (q) {
      return questionCardHTML(q, state.questions.indexOf(q) + 1);
    }).join('');
  }
  return '<div class="list-meta"><span>共 ' + stats.total + ' 题 · 显示 ' + visible.length + ' 题</span>'
    + '<span class="lm-sub">编辑内容会自动保存在本次校对中</span></div>' + cards;
}

function renderEditView() {
  const content = $('#content');
  if (!content) return;
  if (!state.questions.length) {
    content.innerHTML = state.emptyReason === 'answerOnly' ? answerOnlyStateHTML() : emptyStateHTML();
    return;
  }
  const stats = computeStats();
  let notice = '';
  if (state.parseWarnings.length) {
    const more = state.parseWarnings.length > 2 ? '，共 ' + state.parseWarnings.length + ' 条' : '';
    notice = '<div class="notice"><span class="notice-dot"></span>'
      + '<span>解析提示：' + esc(state.parseWarnings.slice(0, 2).join('；')) + more + '</span>'
      + '<button type="button" data-act="dismiss-notice">知道了</button></div>';
  }
  const aiNotice = state.aiWarning
    ? '<div class="notice ai"><span class="notice-dot"></span>'
      + '<span>' + esc(state.aiWarning) + '</span>'
      + '<button type="button" data-act="dismiss-ai-warn">知道了</button></div>'
    : '';
  content.innerHTML = aiNotice + notice + filterBarHTML(stats)
    + '<div class="qlist" id="qlist">' + renderListHTML() + '</div>';
  updateSelectionUI();
  requestAnimationFrame(autoGrowAll);
}

function refreshList() {
  const list = $('#qlist');
  if (!list) { renderEditView(); return; }
  list.innerHTML = renderListHTML();
  updateFilterCounts();
  updateSelectionUI();
  requestAnimationFrame(autoGrowAll);
}

function updateFilterCounts() {
  const s = computeStats();
  const map = { all: s.total, judge: s.judge, choice: s.choice, issue: s.issues };
  Object.keys(map).forEach(function (key) {
    const el = document.querySelector('[data-count="' + key + '"]');
    if (el) el.textContent = String(map[key]);
  });
}

function updateStatsOnly() {
  renderStats();
  updateFilterCounts();
}

function autoGrow(el) {
  if (!el) return;
  el.style.height = 'auto';
  const max = el.classList.contains('stem') ? 420 : 260;
  const height = Math.min(el.scrollHeight + 2, max);
  el.style.height = height + 'px';
  el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden';
}

function autoGrowAll() {
  $$('.autogrow').forEach(autoGrow);
}

function updateViewTabs() {
  $$('.view-tab').forEach(function (btn) {
    const on = btn.dataset.view === state.view;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', String(on));
  });
}

function renderMain() {
  renderStats();
  if (state.view === 'edit') renderEditView();
  else renderPreviewView();
  renderActionbar();
  renderUndoBar();
}

/* ===== 底部导出条 ===== */
function renderActionbar() {
  const bar = $('#actionbar');
  if (!bar) return;
  if (state.view !== 'edit' || !state.questions.length) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }
  const subject = SUBJECTS.find(function (s) { return s.id === state.subject; }) || SUBJECTS[1];
  const target = state.bankDir ? joinPath(state.bankDir, subject.folder, 'bank.json') : '尚未选择题库目录';
  const replace = state.mergeMode === 'replace';
  bar.hidden = false;
  bar.innerHTML = '<div class="actionbar-left">'
    + '<div class="merge-row"><span class="mini-label">合并方式</span>'
    + '<label class="radio-pill"><input type="radio" name="mergeMode" value="append" ' + (replace ? '' : 'checked') + '>'
    + '<span class="dot"></span><span>追加到现有题库 <em>保留旧题</em></span></label>'
    + '<label class="radio-pill"><input type="radio" name="mergeMode" value="replace" ' + (replace ? 'checked' : '') + '>'
    + '<span class="dot"></span><span>覆盖重建该科题库</span></label>'
    + '</div>'
    + '<div class="merge-hint ' + (replace ? 'danger' : '') + '">'
    + (replace
      ? '覆盖重建会删除该科旧题，请确认已核对完毕。'
      : '版本将写为 <b>' + todayStr() + '</b>；同日重复导出自动递增为 .2。')
    + ' 目标：<span class="path-inline" title="' + esc(target) + '">' + esc(shortPath(target, 52)) + '</span>'
    + '</div></div>'
    + '<div class="actionbar-right">'
    + (state.lastExport ? '<button class="btn gold sm" type="button" data-act="manifest">重建 manifest.json</button>' : '')
    + '<button class="btn ghost" type="button" data-act="validate">校验题目</button>'
    + '<button class="btn primary" type="button" data-act="export">导出 bank.json</button>'
    + '</div>';
}

/* ===== 题库预览 ===== */
// 预览稿里把 C_10^3、x^2 这类题库写法显示成上下标，编辑框仍保留原始文本。
function paperRich(value) {
  const html = esc(value).replace(/([A-Za-z0-9)\]])(?:_\{([^}]+)\}|_([A-Za-z0-9]+))?(?:\^\{([^}]+)\}|\^([A-Za-z0-9]+))?/g,
    function (all, base, subBrace, subPlain, supBrace, supPlain) {
      if (!subBrace && !subPlain && !supBrace && !supPlain) return all;
      let out = base;
      if (subBrace || subPlain) out += '<sub>' + (subBrace || subPlain) + '</sub>';
      if (supBrace || supPlain) out += '<sup>' + (supBrace || supPlain) + '</sup>';
      return out;
    });
  // 学科网常见 Unicode 上下标：C₂H₄、6.02×10²³、mol⁻¹，预览时转成真正的上下标。
  return html
    .replace(/[₀₁₂₃₄₅₆₇₈₉]+/g, function (m) {
      return '<sub>' + m.replace(/[₀-₉]/g, function (c) { return String(c.charCodeAt(0) - 0x2080); }) + '</sub>';
    })
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, function (m) {
      return '<sup>' + m.replace(/[⁰-⁹]/g, function (c) { return String(c.charCodeAt(0) - 0x2070); })
        .replace(/⁺/g, '+').replace(/⁻/g, '−') + '</sup>';
    });
}

function paperImageList(item, images) {
  const rels = Array.isArray(item.imgs) && item.imgs.length
    ? item.imgs
    : (item.img ? [item.img] : []);
  const byId = images ? images[item.id] : null;
  return rels.map(function (rel, i) {
    if (!images) return '';
    if (images[rel]) return images[rel];
    if (images[item.id + '|' + rel]) return images[item.id + '|' + rel];
    if (Array.isArray(byId)) return byId[i] || '';
    return i === 0 && typeof byId === 'string' ? byId : '';
  }).filter(Boolean);
}

function paperQuestionHTML(item, kind, index, images) {
  const urls = paperImageList(item, images);
  let answer;
  if (kind === 'judge') {
    answer = item.a === true ? '正确' : item.a === false ? '错误' : '未标注';
  } else {
    const idx = Number(item.a);
    const letter = Number.isInteger(idx) && idx >= 0 && idx < 4 ? 'ABCD'[idx] : '—';
    const text = Array.isArray(item.o) && item.o[idx] ? item.o[idx] : '';
    answer = letter + (text ? ' · ' + text : '');
  }
  const options = kind === 'choice' && Array.isArray(item.o)
    ? '<div class="paper-opts">' + item.o.map(function (text, i) {
      return '<div class="paper-opt"><span class="paper-letter">' + 'ABCD'[i] + '</span>' + paperRich(text) + '</div>';
    }).join('') + '</div>'
    : '';

  return '<div class="paper-q">'
    + '<div class="paper-q-head"><span class="paper-no">' + index + '.</span>'
    + '<span class="paper-kind">' + (kind === 'judge' ? '判' : '选') + '</span>'
    + '<span class="paper-lv">' + esc(LEVEL_LABEL[item.lv] || '中等') + '</span></div>'
    + '<div class="paper-stem">' + paperRich(item.q || '') + '</div>'
    + (urls.length ? '<div class="paper-imgs">' + urls.map(function (url, i) {
      return '<img class="paper-img" src="' + esc(url) + '" alt="题目配图 ' + (i + 1) + '">';
    }).join('') + '</div>' : '')
    + options
    + '<div class="paper-answer">'
    + '<div><span class="pa-label">答案</span>' + paperRich(answer) + '</div>'
    + '<div><span class="pa-label">解析</span>' + paperRich(item.why || '（未填写）') + '</div>'
    + '<div><span class="pa-label">提示</span>' + paperRich(item.h || '（未填写）') + '</div>'
    + (item.f ? '<div><span class="pa-label">公式</span>' + paperRich(item.f) + '</div>' : '')
    + '</div></div>';
}

function paperSectionHTML(title, items, kind, images) {
  const body = items.length
    ? items.map(function (item, i) { return paperQuestionHTML(item, kind, i + 1, images); }).join('')
    : '<div class="res-sub">本学科暂无' + (kind === 'judge' ? '判断题' : '选择题') + '。</div>';
  return '<section class="paper-sec"><h2 class="paper-sec-title">' + title
    + '<span>' + items.length + ' 题</span></h2>' + body + '</section>';
}

function renderPreviewView() {
  const content = $('#content');
  if (!content) return;

  if (!state.bankDir) {
    content.innerHTML = '<div class="preview-state"><span class="preview-seal">库</span>'
      + '<h2>还没有选择题库位置</h2>'
      + '<p>先在左侧「题库位置」选择包含十科学科文件夹的目录，再回来查看核对稿。</p>'
      + '<div class="state-actions"><button class="btn primary" type="button" data-act="pick-bank-dir">选择文件夹</button>'
      + '<button class="btn ghost" type="button" data-act="go-edit">去校对</button></div></div>';
    return;
  }

  if (state.preview.loading) {
    content.innerHTML = '<div class="preview-state"><span class="spinner dark"></span><p>正在读取题库…</p></div>';
    return;
  }

  if (state.preview.error) {
    content.innerHTML = '<div class="preview-state"><span class="preview-seal">!</span>'
      + '<h2>读取题库失败</h2><p>' + esc(state.preview.error) + '</p>'
      + '<div class="state-actions"><button class="btn primary" type="button" data-act="retry-preview">重新读取</button></div></div>';
    return;
  }

  const data = state.preview.data;
  const subject = SUBJECTS.find(function (s) { return s.id === state.subject; }) || SUBJECTS[1];

  if (!data || !data.exists) {
    content.innerHTML = '<div class="preview-state"><span class="preview-seal">待</span>'
      + '<h2>该学科还没有 bank.json</h2>'
      + '<p>先在校对视图解析题目并导出，再回来查看 A4 核对稿。</p>'
      + '<div class="state-actions"><button class="btn primary" type="button" data-act="go-edit">去校对</button>'
      + '<button class="btn ghost" type="button" data-act="pick-bank-dir">选择题库位置</button></div></div>';
    return;
  }

  const bank = data.bank || {};
  const judge = Array.isArray(bank.judge) ? bank.judge : [];
  const choice = Array.isArray(bank.choice) ? bank.choice : [];
  const images = data.images || {};
  const total = judge.length + choice.length;
  const errors = data.validation && data.validation.valid === false && Array.isArray(data.validation.errors)
    ? data.validation.errors : [];

  const bar = '<div class="preview-bar">'
    + '<div class="preview-path" title="' + esc(data.path || '') + '">' + esc(subject.label) + ' · ' + esc(data.path || '') + '</div>'
    + '<div class="preview-tools">'
    + '<label class="switch"><input type="checkbox" id="showAnswers" ' + (state.showAnswers ? 'checked' : '') + '>'
    + '<span class="track"></span>显示答案</label>'
    + '<button class="btn sm" type="button" data-act="export-docx">导出 Word</button>'
    + '<button class="btn sm" type="button" data-act="export-pdf">导出 PDF</button>'
    + '<button class="btn sm ghost" type="button" data-act="open-folder">打开文件夹</button>'
    + '</div></div>';

  const warn = errors.length
    ? '<div class="preview-warn"><span class="notice-dot"></span>'
      + '<span>该题库现有 ' + errors.length + ' 处校验问题，建议回到校对视图修正后再导出。</span>'
      + '<button type="button" data-act="go-edit">去校对</button></div>'
    : '';

  const sheet = '<div class="sheet ' + (state.showAnswers ? 'show-answers' : '') + '">'
    + '<div class="sheet-head">'
    + '<div class="sheet-kicker">知识百宝箱 · 外部题库</div>'
    + '<h1>' + esc(subject.label) + '题库 · 核对稿</h1>'
    + '<div class="sheet-meta">版本 ' + esc(bank.version || '未标注')
    + ' · 更新于 ' + esc(bank.updatedAt || bank.version || '—')
    + ' · 共 ' + total + ' 题（判断 ' + judge.length + ' · 选择 ' + choice.length + '）</div>'
    + '<span class="sheet-stamp">核</span></div>'
    + paperSectionHTML('一、判断题', judge, 'judge', images)
    + paperSectionHTML('二、选择题', choice, 'choice', images)
    + '<div class="sheet-foot">题库工坊 · 核对稿仅供校对，不随题库上传</div>'
    + '</div>';

  content.innerHTML = bar + warn + sheet;
}

/* ===== 数据动作 ===== */
function normalizeQuestions(list) {
  return (Array.isArray(list) ? list : []).map(function (raw, index) {
    const q = Object.assign({}, raw);
    q.uid = q.uid || ('q' + (index + 1));
    if (q.kind !== 'judge' && q.kind !== 'choice') {
      q.kind = Array.isArray(q.options) && q.options.length ? 'choice' : 'judge';
    }
    q.q = String(q.q || '').trim();

    if (q.kind === 'choice') {
      let options = Array.isArray(q.options)
        ? q.options.slice(0, 4).map(function (x) { return String(x == null ? '' : x).trim(); })
        : [];
      while (options.length < 4) options.push('');
      q.options = options;
      let ans = q.answer;
      if (typeof ans === 'string') {
        const up = ans.trim().toUpperCase();
        const letter = /[ABCD]/.exec(up);
        ans = letter ? 'ABCD'.indexOf(letter[0]) : Number(ans);
      }
      if (ans === null || ans === undefined || ans === '') ans = null;
      q.answer = ans !== null && Number.isInteger(Number(ans)) ? Number(ans) : null;
      if (q.answer === null && q.answerRaw) {
        const rawLetter = /[ABCD]/.exec(String(q.answerRaw).toUpperCase());
        if (rawLetter) q.answer = 'ABCD'.indexOf(rawLetter[0]);
      }
    } else {
      let ans = q.answer;
      if (typeof ans !== 'boolean') {
        const rawAns = String(q.answerRaw == null ? ans : q.answerRaw).trim();
        if (/正确|对|是|true|√|✓/i.test(rawAns)) ans = true;
        else if (/错误|错|否|false|×|✗/i.test(rawAns)) ans = false;
        else ans = null;
      }
      q.answer = ans;
      q.options = [];
    }

    q.answerRaw = String(q.answerRaw || '').trim();
    q.why = String(q.why || '').trim();
    q.hint = String(q.hint || q.h || '').trim();
    q.level = [1, 2, 3].includes(Number(q.level)) ? Number(q.level) : (Number(state.options.defaultLevel) || 2);

    const imgs = Array.isArray(q.images) ? q.images : (q.images ? [q.images] : []);
    q.images = imgs.filter(function (img) { return img && img.dataUrl; }).slice(0, 30).map(function (img) {
      return {
        id: img.id || ('img' + Date.now()),
        name: img.name || '题目配图',
        mime: img.mime || '',
        size: Number(img.size) || 0,
        dataUrl: img.dataUrl
      };
    });
    q.warnings = Array.isArray(q.warnings)
      ? q.warnings.map(function (w) { return typeof w === 'string' ? w : (w && w.message) || ''; }).filter(Boolean)
      : [];
    return q;
  });
}

function cloneQuestion(q) {
  return Object.assign({}, q, {
    options: (q.options || []).slice(),
    images: (q.images || []).map(function (img) { return Object.assign({}, img); }),
    warnings: (q.warnings || []).slice()
  });
}

function cssEscape(value) {
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
  return String(value).replace(/["\\]/g, '\\$&');
}

function findQuestion(uid) {
  return state.questions.find(function (q) { return q.uid === uid; }) || null;
}

/* ===== 题库目录 ===== */
async function loadDirs(showToast) {
  try {
    const res = await api.detectBankDirs();
    state.dirs = (res && res.dirs) || [];
    const preferred = (res && res.lastBankDir) || state.bankDir || '';
    const picked = state.dirs.find(function (d) { return samePath(d.dir, preferred); }) || state.dirs[0] || null;
    if (picked) {
      state.bankScan = picked;
      state.bankDir = picked.dir;
    } else {
      state.bankScan = null;
      state.bankDir = '';
    }
    renderDir();
    renderSubject();
    if (state.view === 'preview') loadPreview();
    if (showToast) {
      toast(state.dirs.length ? '已重新检测，共 ' + state.dirs.length + ' 个题库位置' : '没有检测到题库位置，可选择本地文件夹', 'info');
    }
  } catch (e) {
    toast(e.message || '检测题库位置失败', 'error');
  }
}

async function changeDir(dir) {
  if (!dir) return;
  try {
    const scan = await api.scanBankDir(dir, true);
    if (scan) {
      state.bankScan = scan;
      state.bankDir = scan.dir || dir;
      renderDir();
      renderSubject();
      renderActionbar();
      if (state.view === 'preview') loadPreview();
      toast('已切换题库位置', 'info');
    }
  } catch (e) {
    toast(e.message || '读取题库目录失败', 'error');
  }
}

async function pickBankDirFlow() {
  try {
    const scan = await api.pickBankDir();
    if (!scan) return;
    if (!state.dirs.some(function (d) { return samePath(d.dir, scan.dir); })) {
      state.dirs = state.dirs.concat([scan]);
    }
    state.bankScan = scan;
    state.bankDir = scan.dir;
    renderDir();
    renderSubject();
    renderActionbar();
    if (state.view === 'preview') loadPreview();
    toast('已选择题库位置', 'success');
  } catch (e) {
    toast(e.message || '选择题库位置失败', 'error');
  }
}

async function refreshScan() {
  if (!state.bankDir) return;
  try {
    const scan = await api.scanBankDir(state.bankDir, false);
    if (scan) {
      state.bankScan = scan;
      renderDir();
      renderSubject();
    }
  } catch (_) { /* 扫描失败不打断导出结果 */ }
}

/* ===== 学科 ===== */
function applyGuessedSubject(id) {
  if (!id || id === state.subject) return;
  if (!SUBJECTS.some(function (s) { return s.id === id; })) return;
  state.subject = id;
  state.validation = {};
  state.selected = new Set();
  state.undo = null;
  state.preview = { loading: false, data: null, error: '' };
  renderSubject();
  renderUndoBar();
}

function setSubject(id) {
  if (!SUBJECTS.some(function (s) { return s.id === id; }) || id === state.subject) return;
  const apply = function () {
    state.subject = id;
    state.questions = [];
    state.validation = {};
    state.selected = new Set();
    state.undo = null;
    state.parseWarnings = [];
    state.exported = false;
    state.lastExport = null;
    state.emptyReason = '';
    state.aiWarning = '';
    state.preview = { loading: false, data: null, error: '' };
    renderSubject();
    renderStats();
    renderActionbar();
    if (state.view === 'edit') renderEditView();
    else loadPreview();
  };
  if (state.questions.length && !state.exported) {
    askConfirm({
      title: '切换学科？',
      message: '当前还有 ' + state.questions.length + ' 道未导出的题目，切换学科会清空这次校对结果。',
      confirmText: '仍要切换',
      danger: true
    }).then(function (ok) { if (ok) apply(); });
  } else {
    apply();
  }
}

/* ===== 导入 ===== */
function switchImportTab(tab) {
  state.importTab = tab;
  renderImport();
  if (tab === 'text') {
    setTimeout(function () { const ta = $('#importText'); if (ta) ta.focus(); }, 30);
  }
}

async function pickImportFile() {
  try {
    const file = await api.pickImportFile();
    if (!file) return;
    state.importFile = file;
    state.importTab = 'file';
    renderImport();
    const guess = guessSubject(file.name);
    if (guess && guess !== state.subject && (!state.questions.length || state.exported)) applyGuessedSubject(guess);
    toast('已选择「' + file.name + '」', 'info');
  } catch (e) {
    toast(e.message || '选择文件失败', 'error');
  }
}

async function startParse() {
  if (state.parsing) return;

  if (state.importTab === 'text' && !state.importText.trim()) {
    toast('请先粘贴题目文本', 'error');
    const ta = $('#importText');
    if (ta) ta.focus();
    return;
  }

  if (state.importTab === 'file' && !state.importFile) {
    await pickImportFile();
    if (!state.importFile) return;
  }

  if (state.questions.length && !state.exported) {
    const ok = await askConfirm({
      title: '重新解析？',
      message: '当前有 ' + state.questions.length + ' 道未导出的题目，重新解析会替换这次校对结果。',
      confirmText: '重新解析',
      danger: true
    });
    if (!ok) return;
  }

  const useAi = Boolean($('#optAi') && $('#optAi').checked) && aiIsReady();
  state.parsing = true;
  state.parseStep = 0;
  state.aiBusy = false;
  state.aiWarning = '';
  state.emptyReason = '';
  updateParseUI();
  const timer = setInterval(function () {
    if (state.parseStep < 2) setParseStep(state.parseStep + 1);
  }, 820);
  const previousSubject = state.subject;

  try {
    let result;
    if (state.importTab === 'text') {
      const guess = guessSubject(state.importText);
      if (guess) applyGuessedSubject(guess);
      result = await api.parseText(state.importText, Object.assign({}, state.options));
    } else {
      const guess = guessSubject(state.importFile.name);
      if (guess) applyGuessedSubject(guess);
      result = await api.parseFile(state.importFile.path, Object.assign({}, state.options));
    }

    if (!result || result.ok === false) {
      throw new Error((result && result.message) || '解析失败，请检查文档内容');
    }

    setParseStep(2);
    state.lastParse = {
      aiText: String(result.aiText || (state.importTab === 'text' ? state.importText : '') || ''),
      aiTitle: String(result.aiTitle || (state.importFile && state.importFile.name) || ''),
      answerOnly: !!result.answerOnly
    };
    const questions = normalizeQuestions(result.questions);
    if (!questions.length) {
      if (state.lastParse.answerOnly) {
        state.questions = [];
        state.selected = new Set();
        state.undo = null;
        state.parseWarnings = [];
        state.aiWarning = '';
        state.emptyReason = 'answerOnly';
        state.exported = false;
        state.lastExport = null;
        state.validation = {};
        state.search = '';
        state.kindFilter = 'all';
        state.view = 'edit';
        updateViewTabs();
        renderMain();
        if (useAi && aiIsReady() && typeof api.aiEnhance === 'function') {
          toast('规则只识别到答案，正在用 AI 还原题目', 'info');
          restoreWithAi();
        } else {
          toast('只识别到答案和解析，可尝试用 AI 还原题目', 'info');
        }
        return;
      }
      throw new Error('没有识别到题目，请检查题号、答案与选项格式');
    }

    state.questions = questions;
    state.selected = new Set();
    state.undo = null;
    state.parseWarnings = Array.isArray(result.warnings) ? result.warnings : [];
    state.exported = false;
    state.lastExport = null;
    state.validation = {};
    state.search = '';
    state.kindFilter = 'all';
    state.view = 'edit';
    updateViewTabs();
    renderMain();
    const stats = computeStats();
    toast('已识别 ' + questions.length + ' 题：判断 ' + stats.judge + ' · 选择 ' + stats.choice, 'success');

    if (useAi && aiIsReady() && typeof api.aiEnhance === 'function') {
      state.aiBusy = true;
      clearInterval(timer);
      setParseStep(2);
      updateParseUI();
      try {
        const enhanced = await api.aiEnhance({
          questions: state.questions.map(cloneQuestion),
          rawText: state.lastParse.aiText,
          title: state.lastParse.aiTitle,
          subject: state.subject
        });
        if (!enhanced || enhanced.ok === false) {
          throw new Error((enhanced && enhanced.error) || 'AI 没有返回结果');
        }
        const enhancedList = normalizeQuestions(enhanced.questions);
        if (!enhancedList.length) throw new Error('AI 没有返回可用的题目');
        state.questions = enhancedList;
        state.selected = new Set();
        state.undo = null;
        state.aiWarning = '';
        renderMain();
        const added = Number(enhanced.added || 0);
        const filled = Number(enhanced.filled || 0);
        const count = added || filled;
        if (count > 0) toast((added ? 'AI 还原 ' : 'AI 补全 ') + count + ' 题，请核对', 'success');
        if (enhanced.message) toast(enhanced.message, 'info');
      } catch (aiError) {
        state.aiWarning = 'AI 补全失败：' + (aiError.message || '请求异常') + '，已保留规则解析结果';
        renderEditView();
        toast('AI 补全失败，已保留规则解析结果', 'info');
      } finally {
        state.aiBusy = false;
        updateParseUI();
      }
    }
  } catch (e) {
    if (state.subject !== previousSubject) {
      state.subject = previousSubject;
      renderSubject();
    }
    toast(e.message || '解析失败，请稍后重试', 'error');
  } finally {
    clearInterval(timer);
    state.parsing = false;
    state.parseStep = -1;
    updateParseUI();
  }
}

/* ===== 校验 ===== */
async function runValidation(options) {
  const opts = options || {};
  if (!state.questions.length) {
    toast('没有可校验的题目', 'info');
    return { valid: true, invalid: 0, results: [] };
  }
  const busyBtn = opts.silent ? null : document.querySelector('#actionbar [data-act="validate"]');
  if (busyBtn) setBtnBusy(busyBtn, true, '校验中…');
  try {
    const res = await api.validateQuestions(state.questions, state.subject);
    const map = {};
    (res.results || []).forEach(function (item) { map[item.uid] = item.errors || []; });
    state.validation = map;
    refreshList();
    renderStats();
    if (!opts.silent) {
      if (res.valid) toast('校验通过，共 ' + state.questions.length + ' 题可导出', 'success');
      else {
        toast('发现 ' + res.invalid + ' 题待修正，已标红对应字段', 'error');
        scrollToFirstError();
      }
    }
    return res;
  } catch (e) {
    toast(e.message || '校验失败', 'error');
    return { valid: false, invalid: state.questions.length, results: [] };
  } finally {
    if (busyBtn) {
      const live = document.querySelector('#actionbar [data-act="validate"]');
      setBtnBusy(live, false);
    }
  }
}

function scrollToFirstError() {
  const first = state.questions.find(function (q) { return (state.validation[q.uid] || []).length; });
  if (!first) return;
  requestAnimationFrame(function () {
    const card = document.querySelector('.qcard[data-uid="' + cssEscape(first.uid) + '"]');
    if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

/* ===== 导出 ===== */
function setBtnBusy(btn, busy, text) {
  if (!btn) return;
  if (busy) {
    btn.dataset.idle = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.textContent = text || '处理中…';
  } else {
    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (btn.dataset.idle) btn.textContent = btn.dataset.idle;
  }
}

function applyExportErrors(errors) {
  let changed = false;
  const map = Object.assign({}, state.validation);
  (errors || []).forEach(function (err) {
    if (err && err.uid) {
      map[err.uid] = (map[err.uid] || []).concat([{ field: err.field, message: err.message }]);
      changed = true;
    }
  });
  if (changed) {
    state.validation = map;
    refreshList();
    renderStats();
  }
}

function openExportErrors(errors, warnings) {
  const rows = (errors || []).map(function (err) {
    const label = FIELD_LABEL[err.field] || err.field || '题库';
    return '<div class="err-line"><span class="err-field">' + esc(label) + '</span><span>' + esc(err.message || '未知错误') + '</span></div>';
  }).join('');
  const warnRows = (warnings || []).map(function (w) {
    return '<div class="skip-line">' + esc(typeof w === 'string' ? w : w.message || '') + '</div>';
  }).join('');
  openModal('<div class="modal wide danger">'
    + '<h3><span class="modal-seal">!</span>导出未完成</h3>'
    + '<p>题库没有写入，请修正下面列出的问题后再导出。</p>'
    + '<div class="err-list">' + (rows || '<div class="err-line">题库目录不可写，请检查权限。</div>') + '</div>'
    + (warnRows ? '<div class="res-sub">提示</div><div class="skip-list">' + warnRows + '</div>' : '')
    + '<div class="modal-actions"><button class="btn primary" type="button" data-modal-close>返回修改</button></div>'
    + '</div>');
}

function openExportResult(res) {
  const subject = SUBJECTS.find(function (s) { return s.id === state.subject; }) || SUBJECTS[1];
  const added = res.added || { judge: 0, choice: 0 };
  const images = Array.isArray(res.images) ? res.images : [];
  const skipped = Array.isArray(res.skipped) ? res.skipped : [];
  const warnings = Array.isArray(res.warnings) ? res.warnings : [];

  const skipRows = skipped.map(function (item) {
    const idx = state.questions.findIndex(function (q) { return q.uid === item.uid; });
    const no = idx >= 0 ? '第 ' + (idx + 1) + ' 题' : '题目';
    return '<div class="skip-line"><span>' + no + '：' + esc(item.reason || '已跳过') + '</span></div>';
  }).join('');
  const warnRows = warnings.map(function (w) {
    return '<div class="skip-line">' + esc(typeof w === 'string' ? w : w.message || '') + '</div>';
  }).join('');

  const modal = openModal('<div class="modal wide">'
    + '<div class="res-head"><span class="res-seal">成</span><div>'
    + '<h3>导出完成</h3><p>已写入「' + esc(subject.label) + '」题库，知识百宝箱下次启动即可读取。</p></div></div>'
    + '<div class="res-path">' + esc(res.path || '') + '</div>'
    + '<div class="res-grid">'
    + '<div class="res-item"><span>新增判断</span><b>' + added.judge + '</b></div>'
    + '<div class="res-item"><span>新增选择</span><b>' + added.choice + '</b></div>'
    + '<div class="res-item"><span>跳过重复</span><b>' + skipped.length + '</b></div>'
    + '<div class="res-item"><span>写入配图</span><b>' + images.length + '</b></div>'
    + '</div>'
    + (skipRows ? '<div class="res-sub">已跳过</div><div class="skip-list">' + skipRows + '</div>' : '')
    + (warnRows ? '<div class="res-sub">校验提示</div><div class="skip-list">' + warnRows + '</div>' : '')
    + '<div class="modal-actions">'
    + '<button class="btn ghost" type="button" data-modal-close>完成</button>'
    + '<button class="btn" type="button" data-res-open>打开文件夹</button>'
    + '<button class="btn gold" type="button" data-res-manifest>重建 manifest.json</button>'
    + '<button class="btn primary" type="button" data-res-continue>继续导入</button>'
    + '</div></div>');

  const openBtn = modal.root.querySelector('[data-res-open]');
  if (openBtn) {
    openBtn.addEventListener('click', function () {
      api.revealPath(res.path).catch(function () { /* 定位失败不提示 */ });
      toast('已在文件夹中定位 bank.json', 'info');
    });
  }
  const manifestBtn = modal.root.querySelector('[data-res-manifest]');
  if (manifestBtn) {
    manifestBtn.addEventListener('click', function () {
      modal.close();
      rebuildManifestFlow();
    });
  }
  const continueBtn = modal.root.querySelector('[data-res-continue]');
  if (continueBtn) {
    continueBtn.addEventListener('click', function () {
      modal.close();
      continueImport();
    });
  }
}

async function exportBankFile() {
  if (state.busy.export) return;
  if (!state.bankDir) {
    toast('请先选择题库位置', 'error');
    return;
  }
  if (!state.questions.length) {
    toast('没有可导出的题目', 'error');
    return;
  }

  const btn = document.querySelector('#actionbar [data-act="export"]');
  setBtnBusy(btn, true, '正在导出…');
  state.busy.export = true;
  try {
    const check = await runValidation({ silent: true });
    if (!check.valid) {
      toast('还有 ' + check.invalid + ' 题待修正，已在卡片标红', 'error');
      scrollToFirstError();
      return;
    }

    if (state.mergeMode === 'replace') {
      const subject = SUBJECTS.find(function (s) { return s.id === state.subject; }) || SUBJECTS[1];
      const ok = await askConfirm({
        title: '覆盖重建该科题库？',
        message: '会用当前 ' + state.questions.length + ' 道题替换「' + subject.label + '」的 bank.json，该科旧题会被删除，无法从题库恢复。',
        confirmText: '覆盖重建',
        danger: true
      });
      if (!ok) return;
    }

    const result = await api.exportBank({
      dir: state.bankDir,
      subject: state.subject,
      mergeMode: state.mergeMode,
      questions: state.questions.map(cloneQuestion)
    });

    if (!result || result.ok === false) {
      const errors = (result && result.errors) || [{ field: 'bank', message: '导出失败，请检查题库目录权限' }];
      applyExportErrors(errors);
      openExportErrors(errors, result && result.warnings);
      return;
    }

    state.exported = true;
    state.lastExport = result;
    renderActionbar();
    toast('已导出 ' + (result.added.judge + result.added.choice) + ' 题到 bank.json', 'success');
    openExportResult(result);
    await refreshScan();
  } catch (e) {
    toast(e.message || '导出失败', 'error');
  } finally {
    state.busy.export = false;
    const live = document.querySelector('#actionbar [data-act="export"]');
    setBtnBusy(live, false);
  }
}

/* ===== 重建清单 ===== */
function openManifestResult(res) {
  const ok = Boolean(res && res.ok);
  const output = (res && (res.output || res.message)) || '（无输出）';
  const modal = openModal('<div class="modal wide">'
    + '<h3>重建 manifest.json</h3>'
    + '<p class="res-status ' + (ok ? 'ok' : 'bad') + '">' + (ok ? '已完成扫描，清单已更新。' : '重建失败，请检查命令输出。') + '</p>'
    + '<pre class="mono-out">' + esc(output) + '</pre>'
    + '<div class="modal-actions"><button class="btn ghost" type="button" data-modal-close>关闭</button>'
    + '<button class="btn" type="button" data-open-dir>打开题库目录</button></div></div>');
  const openBtn = modal.root.querySelector('[data-open-dir]');
  if (openBtn) {
    openBtn.addEventListener('click', function () {
      api.openPath(state.bankDir).catch(function () { /* 打开失败不提示 */ });
    });
  }
}

function rebuildManifestFlow() {
  if (!state.bankDir) {
    toast('请先选择题库位置', 'error');
    return;
  }
  askConfirm({
    title: '重建 manifest.json？',
    message: '会扫描整个题库目录并覆盖现有清单，请确认各科 bank.json 已导出完毕。',
    confirmText: '开始重建'
  }).then(async function (ok) {
    if (!ok) return;
    const btn = document.querySelector('#actionbar [data-act="manifest"]');
    setBtnBusy(btn, true, '重建中…');
    try {
      const res = await api.rebuildManifest(state.bankDir);
      openManifestResult(res);
      toast(res && res.ok ? 'manifest.json 已重建' : '重建失败，请查看命令输出', res && res.ok ? 'success' : 'error');
    } catch (e) {
      toast(e.message || '重建清单失败', 'error');
    } finally {
      const live = document.querySelector('#actionbar [data-act="manifest"]');
      setBtnBusy(live, false);
    }
  });
}

/* ===== 卡片交互 ===== */
function clearFieldError(uid, field, card) {
  const errs = state.validation[uid];
  if (!errs || !errs.length) return;
  state.validation[uid] = errs.filter(function (e) { return e.field !== field; });
  const root = card || document.querySelector('.qcard[data-uid="' + cssEscape(uid) + '"]');
  if (!root) return;
  $$('[data-err-for="' + field + '"]', root).forEach(function (el) { el.remove(); });
  $$('[data-err-target="' + field + '"]', root).forEach(function (el) { el.classList.remove('is-error'); });
  if (!(state.validation[uid] || []).length) {
    root.classList.remove('has-error');
    const chip = root.querySelector('.qhead .chip.red');
    if (chip) chip.remove();
  }
}

function imageExt(mime) {
  const map = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/bmp': '.bmp'
  };
  return map[String(mime || '').toLowerCase()] || '.png';
}

async function chooseImage(uid, index) {
  const q = findQuestion(uid);
  if (!q) return;
  let picked;
  try {
    picked = await api.pickImage();
  } catch (e) {
    toast(e.message || '读取配图失败', 'error');
    return;
  }
  if (!picked) return;
  const list = Array.isArray(picked) ? picked : [picked];
  const valid = [];
  list.forEach(function (img, i) {
    if (!img || !img.dataUrl) {
      toast('配图数据为空，请重新选择', 'error');
      return;
    }
    if (Number(img.size) > 3 * 1024 * 1024) {
      toast('图片「' + (img.name || '配图') + '」超过 3 MB，请压缩后再用', 'error');
      return;
    }
    valid.push({
      id: img.id || ('img' + Date.now() + '-' + i),
      name: img.name || '题目配图',
      mime: img.mime || '',
      size: Number(img.size) || 0,
      dataUrl: img.dataUrl
    });
  });
  if (!valid.length) return;

  const images = (q.images || []).slice();
  const replaceIndex = Number.isInteger(index) && index >= 0 && index < images.length ? index : -1;
  if (replaceIndex >= 0) {
    images[replaceIndex] = valid[0];
  } else {
    for (const img of valid) {
      if (images.length >= 30) {
        toast('每条题目最多 30 张配图，未添加「' + img.name + '」', 'error');
        break;
      }
      images.push(img);
    }
  }
  q.images = images;
  clearFieldError(uid, 'img');
  refreshList();
  updateStatsOnly();
  toast(replaceIndex >= 0
    ? '已替换第 ' + (replaceIndex + 1) + ' 张配图'
    : '已添加配图，共 ' + q.images.length + ' 张', 'success');
}

function deleteQuestion(uid) {
  const q = findQuestion(uid);
  if (!q) return;
  const index = state.questions.indexOf(q) + 1;
  askConfirm({
    title: '删除这道题？',
    message: '第 ' + index + ' 题会从本次校对结果中移除，导出时不再包含。',
    confirmText: '删除',
    danger: true
  }).then(function (ok) {
    if (!ok) return;
    const n = removeByUids([uid]);
    if (!n) return;
    renderMain();
    updateSelectionUI();
    toast('已删除第 ' + index + ' 题，可撤销', 'success');
  });
}

function switchKind(uid, kind) {
  const q = findQuestion(uid);
  if (!q || q.kind === kind) return;
  q.kind = kind;
  if (kind === 'choice') {
    q.options = Array.isArray(q.options) && q.options.length === 4 ? q.options : ['', '', '', ''];
    q.answer = typeof q.answer === 'number' && Number.isInteger(q.answer) ? q.answer : 0;
  } else {
    q.answer = typeof q.answer === 'boolean' ? q.answer : true;
    q.options = [];
  }
  delete state.validation[uid];
  refreshList();
  updateStatsOnly();
}

function setLevel(uid, level) {
  const q = findQuestion(uid);
  if (!q) return;
  q.level = Number(level);
  const card = document.querySelector('.qcard[data-uid="' + cssEscape(uid) + '"]');
  if (card) {
    $$('.level-btn', card).forEach(function (btn) {
      const on = Number(btn.dataset.level) === q.level;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }
  clearFieldError(uid, 'lv', card);
  updateStatsOnly();
}

function setJudgeAnswer(uid, value) {
  const q = findQuestion(uid);
  if (!q) return;
  q.answer = value === 'true';
  const card = document.querySelector('.qcard[data-uid="' + cssEscape(uid) + '"]');
  if (card) {
    $$('[data-act="answer-bool"]', card).forEach(function (btn) {
      btn.classList.toggle('active', (btn.dataset.val === 'true') === q.answer);
    });
  }
  clearFieldError(uid, 'a', card);
  updateStatsOnly();
}

function setChoiceAnswer(uid, index) {
  const q = findQuestion(uid);
  if (!q) return;
  q.answer = Number(index);
  const card = document.querySelector('.qcard[data-uid="' + cssEscape(uid) + '"]');
  if (card) {
    $$('[data-opt-row]', card).forEach(function (row) {
      row.classList.toggle('is-correct', Number(row.dataset.optRow) === q.answer);
    });
  }
  clearFieldError(uid, 'a', card);
  updateStatsOnly();
}

function fillPlaceholders() {
  let changed = 0;
  state.questions.forEach(function (q) {
    let hit = false;
    if (!String(q.why || '').trim()) {
      q.why = '（解析待补充，请写清答案依据与易错点。）';
      hit = true;
    }
    if (!String(q.hint || '').trim()) {
      q.hint = '（知识点提示待补充，请指出考查的考点。）';
      hit = true;
    }
    if (hit) {
      changed += 1;
      if (state.validation[q.uid]) {
        state.validation[q.uid] = state.validation[q.uid].filter(function (e) {
          return e.field !== 'why' && e.field !== 'h';
        });
      }
    }
  });
  if (!changed) {
    toast('解析与提示都已填写，无需补全', 'info');
    return;
  }
  refreshList();
  updateStatsOnly();
  toast('已为 ' + changed + ' 题填入占位内容，请逐题完善', 'success');
}

function applyBatchLevel(level) {
  const list = getFiltered();
  if (!list.length) {
    toast('当前筛选下没有题目', 'info');
    return;
  }
  list.forEach(function (q) {
    q.level = Number(level);
    if (state.validation[q.uid]) {
      state.validation[q.uid] = state.validation[q.uid].filter(function (e) { return e.field !== 'lv'; });
    }
  });
  refreshList();
  updateStatsOnly();
  toast('已将 ' + list.length + ' 题难度设为' + LEVEL_LABEL[level], 'success');
}

/* ===== 预览与导出稿 ===== */
async function loadPreview() {
  state.view = 'preview';
  if (!state.bankDir) {
    state.preview = { loading: false, data: null, error: '' };
    updateViewTabs();
    renderMain();
    return;
  }
  state.preview = { loading: true, data: null, error: '' };
  updateViewTabs();
  renderMain();
  try {
    const data = await api.readBank(state.bankDir, state.subject);
    state.preview = { loading: false, data: data, error: '' };
  } catch (e) {
    state.preview = { loading: false, data: null, error: e.message || '读取题库失败' };
  }
  if (state.view === 'preview') {
    renderMain();
    const content = $('#content');
    if (content) content.scrollTop = 0;
  }
}

function switchView(view) {
  if (view === state.view) return;
  if (view === 'preview') {
    loadPreview();
  } else {
    state.view = 'edit';
    updateViewTabs();
    renderMain();
  }
}

async function exportPrintable(kind) {
  if (!state.preview.data || !state.preview.data.exists) {
    toast('该学科还没有 bank.json，请先导出题库', 'error');
    return;
  }
  const act = kind === 'docx' ? 'export-docx' : 'export-pdf';
  const btn = document.querySelector('#content [data-act="' + act + '"]');
  setBtnBusy(btn, true, '导出中…');
  try {
    const res = kind === 'docx'
      ? await api.exportDocx(state.bankDir, state.subject)
      : await api.exportPdf(state.bankDir, state.subject);
    if (!res) {
      toast('已取消导出', 'info');
      return;
    }
    toast('已导出 ' + (kind === 'docx' ? 'Word' : 'PDF') + ' 核对稿：' + res.path, 'success');
  } catch (e) {
    toast(e.message || ('导出 ' + (kind === 'docx' ? 'Word' : 'PDF') + ' 失败'), 'error');
  } finally {
    const live = document.querySelector('#content [data-act="' + act + '"]');
    setBtnBusy(live, false);
  }
}

async function openBankFolder() {
  try {
    const path = state.preview.data && state.preview.data.path;
    if (path && api.revealPath) await api.revealPath(path);
    else await api.openPath(state.bankDir);
    toast('已在文件夹中定位 bank.json', 'info');
  } catch (e) {
    toast(e.message || '打开文件夹失败', 'error');
  }
}

function continueImport() {
  state.questions = [];
  state.validation = {};
  state.selected = new Set();
  state.undo = null;
  state.parseWarnings = [];
  state.exported = false;
  state.lastExport = null;
  state.emptyReason = '';
  state.aiWarning = '';
  state.lastParse = null;
  state.importFile = null;
  state.importText = '';
  state.search = '';
  state.kindFilter = 'all';
  const ta = $('#importText');
  if (ta) ta.value = '';
  state.view = 'edit';
  updateViewTabs();
  renderImport();
  renderMain();
  renderActionbar();
  setTimeout(function () {
    const dz = $('#dropzone');
    if (dz && !dz.hidden) dz.scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast('已清空本次校对，可继续导入下一份文档', 'info');
  }, 60);
}

/* ===== 事件绑定 ===== */
/* ===== 自动更新 ===== */
let updateInfo = null;

async function checkUpdate(manual) {
  if (typeof api.checkUpdate !== 'function') {
    if (manual) toast('当前版本不支持检查更新', 'error');
    return;
  }
  const btn = $('#updateEntry');
  if (btn && btn.dataset.busy === '1') return;
  if (btn) {
    btn.dataset.busy = '1';
    btn.disabled = true;
    btn.textContent = '检查中…';
  }
  try {
    const res = await api.checkUpdate();
    if (!res || res.ok === false) throw new Error((res && res.error) || '检查更新失败');
    updateInfo = res;
    if (btn) {
      btn.classList.toggle('has-update', !!res.hasUpdate);
      btn.textContent = res.hasUpdate ? '更新 v' + res.latest : '已是最新';
      btn.title = res.hasUpdate
        ? '发现新版本 v' + res.latest + '，点击查看'
        : '当前已是最新版本 v' + res.current;
    }
    if (res.hasUpdate) {
      if (manual) showUpdateModal(res);
      else toast('发现新版本 v' + res.latest + '，点右上角「更新」查看', 'info', 5000);
    } else if (manual) {
      toast('已是最新版本 v' + res.current, 'success');
    }
  } catch (e) {
    if (btn) {
      btn.textContent = '检查更新';
      btn.classList.remove('has-update');
    }
    if (manual) toast(e.message || '检查更新失败', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      delete btn.dataset.busy;
    }
  }
}

function showUpdateModal(res) {
  const notes = String(res.notes || '').trim();
  const modal = openModal(
    '<div class="modal ai-modal update-modal">'
    + '<div class="res-head"><span class="res-seal">新</span><div>'
    + '<h3>发现新版本 v' + esc(res.latest) + '</h3>'
    + '<p>当前 v' + esc(res.current) + '，更新包请在发布页下载便携版。</p></div></div>'
    + (notes ? '<pre class="update-notes">' + esc(notes) + '</pre>' : '')
    + '<div class="modal-actions"><button class="btn ghost" type="button" data-modal-close>稍后</button>'
    + '<button class="btn primary" type="button" data-update-open>打开发布页</button></div></div>'
  );
  const open = modal.root.querySelector('[data-update-open]');
  if (open) {
    open.addEventListener('click', function () {
      api.openUrl(res.downloadUrl || res.pageUrl || 'https://github.com/luoleiyong/gaokao-countdown/releases');
      modal.close();
    });
  }
}

function bindStatic() {
  const winMin = $('#winMin');
  const winMax = $('#winMax');
  const winClose = $('#winClose');
  if (winMin) winMin.addEventListener('click', function () { api.windowAction('minimize'); });
  if (winMax) winMax.addEventListener('click', function () { api.windowAction('maximize'); });
  if (winClose) winClose.addEventListener('click', function () { api.windowAction('close'); });

  const titlebar = $('#titlebar');
  if (titlebar) {
    titlebar.addEventListener('dblclick', function (e) {
      if (e.target.closest('button')) return;
      api.windowAction('maximize');
    });
  }

  const redetect = $('#btnRedetect');
  if (redetect) redetect.addEventListener('click', function () { loadDirs(true); });
  const pickDirBtn = $('#btnPickDir');
  if (pickDirBtn) pickDirBtn.addEventListener('click', pickBankDirFlow);
  const dirSelect = $('#dirSelect');
  if (dirSelect) dirSelect.addEventListener('change', function () { changeDir(dirSelect.value); });

  const grid = $('#subjectGrid');
  if (grid) {
    grid.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-subject]');
      if (btn) setSubject(btn.dataset.subject);
    });
  }

  $$('.imp-tab').forEach(function (btn) {
    btn.addEventListener('click', function () { switchImportTab(btn.dataset.imptab); });
  });

  const dz = $('#dropzone');
  if (dz) {
    dz.addEventListener('click', pickImportFile);
    dz.addEventListener('dragover', function (e) {
      e.preventDefault();
      dz.classList.add('dragover');
    });
    dz.addEventListener('dragleave', function () { dz.classList.remove('dragover'); });
    dz.addEventListener('drop', handleDrop);
  }

  const chip = $('#fileChip');
  if (chip) {
    chip.addEventListener('click', function (e) {
      if (e.target.closest('[data-file-clear]')) {
        state.importFile = null;
        renderImport();
        toast('已移除文件', 'info');
        return;
      }
      pickImportFile();
    });
  }

  const importText = $('#importText');
  if (importText) {
    importText.addEventListener('input', function () { state.importText = importText.value; });
  }

  const optMode = $('#optMode');
  if (optMode) optMode.addEventListener('change', function () { state.options.mode = optMode.value; });
  const optType = $('#optType');
  if (optType) optType.addEventListener('change', function () { state.options.defaultType = optType.value; });
  const optLevel = $('#optLevel');
  if (optLevel) optLevel.addEventListener('change', function () { state.options.defaultLevel = Number(optLevel.value); });

  const parseBtn = $('#btnParse');
  if (parseBtn) parseBtn.addEventListener('click', startParse);

  const aiEntry = $('#aiEntry');
  if (aiEntry) aiEntry.addEventListener('click', function () { openAiSettings(); });

  const updateEntry = $('#updateEntry');
  if (updateEntry) {
    updateEntry.addEventListener('click', function () {
      if (updateInfo && updateInfo.hasUpdate) showUpdateModal(updateInfo);
      else checkUpdate(true);
    });
  }

  const optAi = $('#optAi');
  if (optAi) {
    optAi.addEventListener('change', function () {
      if (optAi.checked && !aiIsReady()) {
        optAi.checked = false;
        state.aiEnabled = false;
        openAiSettings({
          onReady: function () {
            if (optAi && aiIsReady()) {
              optAi.checked = true;
              state.aiEnabled = true;
              toast('AI 已就绪，已开启辅助解析', 'success');
            }
          }
        });
        return;
      }
      state.aiEnabled = optAi.checked;
    });
  }

  $$('.view-tab').forEach(function (btn) {
    btn.addEventListener('click', function () { switchView(btn.dataset.view); });
  });

  const content = $('#content');
  if (content) {
    content.addEventListener('click', onContentClick);
    content.addEventListener('input', onContentInput);
    content.addEventListener('change', onContentChange);
  }

  const undoBar = $('#undoBar');
  if (undoBar) {
    undoBar.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      if (btn.dataset.act === 'undo') undoDelete();
      else if (btn.dataset.act === 'undo-close') closeUndo();
    });
  }

  const bar = $('#actionbar');
  if (bar) {
    bar.addEventListener('click', function (e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      if (btn.dataset.act === 'validate') runValidation();
      else if (btn.dataset.act === 'export') exportBankFile();
      else if (btn.dataset.act === 'manifest') rebuildManifestFlow();
    });
    bar.addEventListener('change', function (e) {
      if (e.target && e.target.name === 'mergeMode') {
        state.mergeMode = e.target.value;
        renderActionbar();
      }
    });
  }

  document.addEventListener('keydown', function (e) {
    if (!$('#modalLayer').hidden) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && (e.key === 'o' || e.key === 'O')) {
      e.preventDefault();
      pickImportFile();
    } else if (mod && e.key === 'Enter') {
      e.preventDefault();
      startParse();
    } else if (mod && (e.key === 'z' || e.key === 'Z')) {
      const tag = e.target && e.target.tagName;
      if (state.undo && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        undoDelete();
      }
    }
  });

  document.addEventListener('dragover', function (e) {
    if (e.dataTransfer) e.preventDefault();
  });
  document.addEventListener('drop', function (e) {
    if (!e.target.closest('#dropzone')) e.preventDefault();
  });
}

async function handleDrop(e) {
  e.preventDefault();
  const dz = $('#dropzone');
  if (dz) dz.classList.remove('dragover');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!file) return;
  let uriList = '';
  try { uriList = e.dataTransfer.getData('text/uri-list') || ''; } catch (_) { /* 部分环境不提供 */ }
  const name = file.name || '导入文档';
  const ext = ('.' + (name.split('.').pop() || '')).toLowerCase();

  if (/^\.(txt|md|markdown|text)$/.test(ext) && typeof file.text === 'function') {
    try {
      const text = await file.text();
      state.importText = text;
      state.importTab = 'text';
      renderImport();
      const ta = $('#importText');
      if (ta) ta.value = text;
      toast('已读取拖入的文本，可直接开始解析', 'success');
    } catch (_) {
      toast('读取文本失败，请改为粘贴内容', 'error');
    }
    return;
  }

  let filePath = file.path || '';
  if (!filePath && typeof api.pathForFile === 'function') {
    try { filePath = api.pathForFile(file) || ''; } catch (_) { /* 浏览器环境没有 webUtils */ }
  }
  if (filePath) {
    state.importFile = { path: filePath, name: name, ext: ext };
    state.importTab = 'file';
    renderImport();
    const guess = guessSubject(name);
    if (guess && guess !== state.subject && (!state.questions.length || state.exported)) applyGuessedSubject(guess);
    toast('已选择「' + name + '」', 'info');
    return;
  }

  if (uriList) {
    const first = uriList.split(/\r?\n/).find(function (line) { return line && line.charAt(0) !== '#'; });
    if (first && /^file:\/\//i.test(first)) {
      let localPath = decodeURIComponent(first.replace(/^file:\/\//i, ''));
      if (/^\/[A-Za-z]:/.test(localPath)) localPath = localPath.slice(1);
      localPath = localPath.replace(/\//g, '\\');
      state.importFile = { path: localPath, name: name, ext: ext };
      state.importTab = 'file';
      renderImport();
      const guessed = guessSubject(name);
      if (guessed && guessed !== state.subject) applyGuessedSubject(guessed);
      toast('已选择「' + name + '」', 'info');
      return;
    }
  }

  if (MOCK_MODE) {
    state.importFile = { path: '(浏览器演示) ' + name, name: name, ext: ext };
    state.importTab = 'file';
    renderImport();
    toast('演示模式：已接收「' + name + '」', 'info');
    return;
  }

  toast('无法读取拖入文件的路径，请点击「选择文件」', 'error');
}

function onContentClick(e) {
  const chip = e.target.closest('.fchip');
  if (chip) {
    state.kindFilter = chip.dataset.filter;
    $$('.fchip', $('#content')).forEach(function (b) { b.classList.toggle('active', b === chip); });
    refreshList();
    return;
  }

  const actBtn = e.target.closest('[data-act]');
  if (!actBtn) return;
  const act = actBtn.dataset.act;
  const card = e.target.closest('.qcard');
  const uid = card ? card.dataset.uid : '';

  if (act === 'pick-file') pickImportFile();
  else if (act === 'open-text') switchImportTab('text');
  else if (act === 'clear-search') {
    state.search = '';
    renderEditView();
    const input = $('#searchInput');
    if (input) { input.value = ''; input.focus(); }
  } else if (act === 'clear-filter') {
    state.search = '';
    state.kindFilter = 'all';
    renderEditView();
  } else if (act === 'dismiss-notice') {
    state.parseWarnings = [];
    renderEditView();
  } else if (act === 'dismiss-ai-warn') {
    state.aiWarning = '';
    renderEditView();
  } else if (act === 'ai-restore') {
    restoreWithAi();
  } else if (act === 'fill-placeholders') fillPlaceholders();
  else if (act === 'validate') runValidation();
  else if (act === 'export') exportBankFile();
  else if (act === 'manifest') rebuildManifestFlow();
  else if (act === 'add-img') chooseImage(uid, -1);
  else if (act === 'replace-img') chooseImage(uid, Number(actBtn.dataset.index));
  else if (act === 'remove-img') {
    const q = findQuestion(uid);
    const idx = Number(actBtn.dataset.index);
    if (q && Array.isArray(q.images) && Number.isInteger(idx) && idx >= 0 && idx < q.images.length) {
      q.images.splice(idx, 1);
      clearFieldError(uid, 'img');
      refreshList();
      updateStatsOnly();
      toast('已删除第 ' + (idx + 1) + ' 张配图，还剩 ' + q.images.length + ' 张', 'info');
    }
  } else if (act === 'delete') deleteQuestion(uid);
  else if (act === 'delete-selected') deleteSelected();
  else if (act === 'keep-selected') keepSelectedOnly();
  else if (act === 'clear-selection') clearSelection();
  else if (act === 'kind') switchKind(uid, actBtn.dataset.kind);
  else if (act === 'level') setLevel(uid, actBtn.dataset.level);
  else if (act === 'answer-bool') setJudgeAnswer(uid, actBtn.dataset.val);
  else if (act === 'go-edit') switchView('edit');
  else if (act === 'pick-bank-dir') pickBankDirFlow();
  else if (act === 'retry-preview') loadPreview();
  else if (act === 'export-docx') exportPrintable('docx');
  else if (act === 'export-pdf') exportPrintable('pdf');
  else if (act === 'open-folder') openBankFolder();
}

function onContentInput(e) {
  const target = e.target;

  if (target.id === 'searchInput') {
    state.search = target.value;
    const box = target.closest('.search-box');
    if (box) {
      let clearBtn = box.querySelector('.search-clear');
      if (target.value && !clearBtn) {
        clearBtn = document.createElement('button');
        clearBtn.className = 'search-clear';
        clearBtn.type = 'button';
        clearBtn.dataset.act = 'clear-search';
        clearBtn.title = '清除搜索';
        clearBtn.textContent = '×';
        box.appendChild(clearBtn);
      } else if (!target.value && clearBtn) {
        clearBtn.remove();
      }
    }
    refreshList();
    return;
  }

  const card = target.closest('.qcard');
  if (!card) return;
  const uid = card.dataset.uid;
  const q = findQuestion(uid);
  if (!q) return;
  const field = target.dataset.field;
  if (target.classList) target.classList.remove('is-error');

  if (field === 'q') {
    q.q = target.value;
    autoGrow(target);
    clearFieldError(uid, 'q', card);
  } else if (field === 'why') {
    q.why = target.value;
    autoGrow(target);
    clearFieldError(uid, 'why', card);
  } else if (field === 'hint') {
    q.hint = target.value;
    autoGrow(target);
    clearFieldError(uid, 'h', card);
  } else if (field === 'option') {
    const index = Number(target.dataset.index);
    if (!Array.isArray(q.options)) q.options = ['', '', '', ''];
    q.options[index] = target.value;
    if (q.options.length === 4 && q.options.every(function (x) { return String(x || '').trim(); })) {
      clearFieldError(uid, 'o', card);
    }
  }
  updateStatsOnly();
}

function onContentChange(e) {
  const target = e.target;

  if (target.id === 'selectAll') {
    selectAllVisible(target.checked);
    return;
  }

  if (target.dataset && target.dataset.act === 'select-one') {
    const card = target.closest('.qcard');
    if (card) toggleSelection(card.dataset.uid, target.checked);
    return;
  }

  if (target.id === 'showAnswers') {
    state.showAnswers = target.checked;
    const sheet = $('.sheet', $('#content'));
    if (sheet) sheet.classList.toggle('show-answers', state.showAnswers);
    return;
  }

  if (target.id === 'batchLevel') {
    const value = target.value;
    target.value = '';
    if (value) applyBatchLevel(value);
    return;
  }

  if (target.dataset && target.dataset.act === 'answer-index') {
    const card = target.closest('.qcard');
    if (card) setChoiceAnswer(card.dataset.uid, target.value);
  }
}

/* ===== 启动 ===== */
async function init() {
  if (MOCK_MODE) {
    const chip = $('#modeChip');
    if (chip) chip.hidden = false;
  }
  bindStatic();
  renderSubject();
  renderImport();
  renderOptions();
  renderStats();
  renderMain();
  updateViewTabs();
  updateParseUI();

  try {
    const info = await api.appInfo();
    state.appInfo = info;
    const version = $('#appVersion');
    if (version) version.textContent = '题库工坊 v' + ((info && info.version) || '0.1.0');
  } catch (_) {
    const version = $('#appVersion');
    if (version) version.textContent = '题库工坊';
  }

  await loadAiConfig();
  await loadDirs(false);
  setTimeout(function () { checkUpdate(false); }, 1500);
}

document.addEventListener('DOMContentLoaded', init);
