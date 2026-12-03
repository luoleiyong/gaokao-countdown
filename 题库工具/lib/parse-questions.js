'use strict';

// 题目解析核心：把 parse-docx / parse-pdf / parse-text 产出的 block 汇总成题目草稿。
// 输出结构严格对齐 题库工具 的编辑器（见 main.js 与 lib/validate.js）。
//
// 返回 { questions, warnings, answerSection }
// question = { kind, number, q, options[4], answer, answerRaw, why, hint, level, images, warnings, page }

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const MAX_QUESTION_NUMBER = 300;

const JUDGE_TRUE_RE = /^(正确|对|√|T|t|是|真|TRUE|true)$/;
const JUDGE_FALSE_RE = /^(错误|错|×|F|f|否|假|FALSE|false)$/;

// 字段标记：答案 / 解析 / 考点 / 难度
const FIELD_MARK_RE = /(【\s*答案\s*】|【\s*正确答案\s*】|正确答案\s*[:：]|答案\s*[:：]|故选\s*[:：]?|故选为\s*[:：]?|【\s*解析\s*】|【\s*分析\s*】|【\s*解答\s*】|解析\s*[:：]|分析\s*[:：]|解答\s*[:：]|【\s*考点\s*】|【\s*知识点\s*】|考点\s*[:：]|知识点提示\s*[:：]|知识点\s*[:：]|考查\s*[:：]|【\s*考查\s*】|难度\s*[:：])/g;

// 选项标记：A. A． A、 A) （A） 以及表格里的 A<Tab>
const OPTION_MARK_RE = /(^|[ \u3000\t])(?:[（(]\s*([A-Da-d])\s*[)）]|([A-Da-d])[.．、)）:：\t])/g;

// 卷尾答案对：1.A / 1、A / 1 A / 1正确
const PAIR_RE = /(\d{1,3})(?:[.．、)）:：]\s*|[ \u3000\t]+)(正确|错误|√|×|对|错|T|F|[A-Da-d])(?![A-Za-z0-9])/g;

function normalizeSpace(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
}

// 保留制表符：表格里用 \t 分隔「A」和选项内容，不能提前抹掉。
function normalizeKeepTabs(value) {
  return String(value == null ? '' : value)
    .replace(/\u3000/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}

function uniqueStrings(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const text = String(item == null ? '' : item);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

// ---------- 字段拆分 ----------
function fieldKind(marker) {
  if (/答案|故选/.test(marker)) return 'answer';
  if (/解析|分析|解答/.test(marker)) return 'why';
  if (/考点|知识点|考查/.test(marker)) return 'hint';
  return 'level';
}

// 把一行拆成 text / answer / why / hint / level 片段；字段值延伸到下一个标记。
function splitFieldSegments(text) {
  const src = String(text == null ? '' : text);
  const marks = [];
  FIELD_MARK_RE.lastIndex = 0;
  let m;
  while ((m = FIELD_MARK_RE.exec(src))) {
    marks.push({ index: m.index, end: FIELD_MARK_RE.lastIndex, marker: m[1], kind: fieldKind(m[1]) });
    if (FIELD_MARK_RE.lastIndex === m.index) FIELD_MARK_RE.lastIndex = m.index + 1;
  }
  if (!marks.length) return [{ kind: 'text', value: src }];

  const segments = [];
  let last = 0;
  for (let i = 0; i < marks.length; i += 1) {
    const mark = marks[i];
    if (mark.index > last) {
      segments.push({ kind: 'text', value: src.slice(last, mark.index) });
    }
    const stop = i + 1 < marks.length ? marks[i + 1].index : src.length;
    segments.push({ kind: mark.kind, value: src.slice(mark.end, stop).trim() });
    last = stop;
  }
  return segments;
}

// ---------- 答案标记归一化 ----------
function normalizeAnswerRaw(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  if (JUDGE_TRUE_RE.test(s)) return { bool: true, raw: s };
  if (JUDGE_FALSE_RE.test(s)) return { bool: false, raw: s };
  if (/^[A-Da-d]{1,4}$/.test(s)) {
    const upper = s.toUpperCase();
    return { index: upper.charCodeAt(0) - 65, multi: upper.length > 1, raw: s };
  }
  return null;
}

// 从「A」「（√）」「AB」「正确」等文本里取第一个答案标记。
function answerTokenFromValue(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return null;
  const m = s.match(/^[（(【\[]?\s*(正确|错误|√|×|对|错|T|F|[A-Da-d]{1,4})/);
  if (!m) return null;
  const raw = m[1];
  const after = s.charAt(m.index + m[0].length);
  // 避免把 Apple / The 这类英文单词首字母当答案
  if (/[A-Za-z]/.test(after) && /^[A-Da-d]/.test(raw)) return null;
  return normalizeAnswerRaw(raw);
}

function parseLevelText(value) {
  const s = String(value == null ? '' : value).trim();
  if (!s) return null;
  const m = s.match(/(基础|简单|容易|中等|中档|普通|困难|较难|难)/);
  if (m) {
    if (/基础|简单|容易/.test(m[1])) return 1;
    if (/中等|中档|普通/.test(m[1])) return 2;
    return 3;
  }
  const stars = (s.match(/★/g) || []).length;
  if (stars) return stars >= 3 ? 3 : (stars === 2 ? 2 : 1);
  const digit = s.match(/[123]/);
  if (digit) return Number(digit[0]);
  return null;
}

// ---------- 小节标题 ----------
function stripHeadingPrefix(text) {
  return String(text == null ? '' : text)
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/^[一二三四五六七八九十百零\d]+\s*[、.．]\s*/, '')
    .replace(/[:：]\s*$/, '')
    .trim();
}

function detectTypeHeading(text) {
  // 「二、多项选择题：本题共3小题……」要先按第一个冒号截断，再判断题型，
  // 否则带分值说明的标题会被当成选项续行。
  const raw = String(text == null ? '' : text).replace(/[:：].*$/, '');
  const s = stripHeadingPrefix(raw);
  if (!s || s.length > 20) return null;
  if (/^(判断|判断正误|正误判断)(题)?$/.test(s)) return 'judge';
  if (/^(单项选择|多项选择|不定项选择|单选|多选|选择)题?$/.test(s)) return 'choice';
  return null;
}

function isAnswerHeading(text) {
  const s = stripHeadingPrefix(text);
  if (!s || s.length > 16) return false;
  return /^(参考答案(与|及)?解析|参考答案|答案与解析|答案及解析|答案解析|解析与答案|答案|解析)$/.test(s);
}

// 填空题 / 解答题等非选择题小节不进入题库，遇到后跳过整节，避免公式图并进上一题。
function detectSkipHeading(text) {
  const raw = String(text == null ? '' : text).replace(/[:：].*$/, '');
  const s = stripHeadingPrefix(raw);
  if (!s || s.length > 26) return false;
  return /^(填空题|解答题|计算题|证明题|实验题|综合题|应用题|非选择题|选考题|作文题|第\s*[ⅡII]+\s*卷)/.test(s);
}

// PDF 页脚、页码、导出稿水印不应混进题干 / 解析 / 知识点提示。
function isPageNoise(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return false;
  if (/^(由题库工坊生成|题库工坊\s*·|知识百宝箱\s*·|仅用于人工核对)/.test(s)) return true;
  if (/^第\s*\d+\s*页(\s*[/／]\s*共?\s*\d+\s*页)?$/.test(s)) return true;
  if (/^\d+\s*[/／]\s*\d+$/.test(s)) return true;
  if (/^[-—–]\s*\d+\s*[-—–]$/.test(s)) return true;
  if (/^共\s*\d+\s*页$/.test(s)) return true;
  return false;
}

// 卷首考试须知：常写成 1. 2. 3. 4.，会被误当成前四题，必须单独过滤。
function isInstructionNoise(text) {
  const s = String(text == null ? '' : text)
    .replace(/^\s*\d{1,3}\s*[.．、)）:：]?\s*/, '')
    .trim();
  if (!s) return false;
  return /^(本试卷|本大题|答题前|答卷前|考生务必|请考生|注意事项|考试结束后|满分\s*\d+\s*分|考试时间\s*\d+|可能用到的相对原子质量|选择题须使用|非选择题在答题卡|回答选择题时|回答非选择题时|将答案写在答题卡|写在本试卷)/.test(s);
}

// ---------- 题号 ----------
function detectQuestionStart(text, expectedNumber) {
  const src = String(text == null ? '' : text);

  let m = src.match(/^\s*第\s*(\d{1,3})\s*题\s*[.．、:：]?\s*(.*)$/);
  if (m) return makeQStart(m[1], m[2]);

  m = src.match(/^\s*(\d{1,3})([.．、)）\t])\s*(.*)$/);
  if (m) {
    const sep = m[2];
    const rest = m[3] || '';
    // 2.5 这类小数不是新题号；但如果题号正好接在上一题后面，
    // 允许「4.5 名男生…」这种题干本身以数字开头的情况。
    if ((sep === '.' || sep === '．') && /^\d/.test(rest)) {
      const num = Number(m[1]);
      if (!(expectedNumber != null && num === Number(expectedNumber))) return null;
    }
    return makeQStart(m[1], rest);
  }

  // 学科网导出稿偶尔把「4 与“藏粮于仓”相比……」写成数字 + 空格，没有标点。
  // 只在题号正好等于上一题 +1 时接受，避免把「2 3 个」这类正文当题。
  m = src.match(/^\s*(\d{1,3})[ \u3000]+([\u4e00-\u9fa5“”"'(（].*)$/);
  if (m) {
    const num = Number(m[1]);
    if (expectedNumber != null && num === Number(expectedNumber) && m[2].trim().length >= 4) {
      return makeQStart(m[1], m[2]);
    }
  }
  return null;
}

function makeQStart(numberStr, rest) {
  const number = Number(numberStr);
  if (!(number >= 1 && number <= MAX_QUESTION_NUMBER)) return null;
  return { number: String(number), rest: String(rest == null ? '' : rest).trim() };
}

// ---------- 选项 ----------
function splitOptions(text) {
  // 学科网数学卷常把选项写成「B 若，，则」：字母后只有空格，没有点号。
  // 只把行首单个 A-D + 空白补成 B．，避免正文里的 A 被误判。
  let src = String(text == null ? '' : text);
  src = src.replace(/^([A-Da-d])[ \u3000]+(?=\S)/, (all, letter) => letter.toUpperCase() + '．');
  const marks = [];
  OPTION_MARK_RE.lastIndex = 0;
  let m;
  while ((m = OPTION_MARK_RE.exec(src))) {
    const lead = m[1] ? m[1].length : 0;
    const start = m.index + lead;
    const letter = (m[2] || m[3] || '').toUpperCase();
    marks.push({ letter, start, end: OPTION_MARK_RE.lastIndex });
    if (OPTION_MARK_RE.lastIndex <= m.index) OPTION_MARK_RE.lastIndex = m.index + 1;
  }
  if (!marks.length) return [];
  const out = [];
  for (let i = 0; i < marks.length; i += 1) {
    const stop = i + 1 < marks.length ? marks[i + 1].start : src.length;
    out.push({ letter: marks[i].letter, start: marks[i].start, end: marks[i].end, text: src.slice(marks[i].end, stop).trim() });
  }
  return out;
}

function cleanOptionText(text) {
  return String(text == null ? '' : text)
    .replace(/[（(]\s*(√|×|正确|错误|对|错|T|F)\s*[)）]\s*$/i, '')
    .replace(/\s*[√×]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- 题目草稿 ----------
function createDraft(number, page, sectionType) {
  return {
    number: String(number),
    stemLines: [],
    options: ['', '', '', ''],
    optSeen: new Set(),
    lastOpt: -1,
    answerInline: null,
    whyLines: [],
    hintLines: [],
    level: null,
    images: [],
    warnings: [],
    page: page || 1,
    sectionType: sectionType || null
  };
}

function applyAnswerToken(cur, token) {
  if (!token) return;
  if (cur.answerInline) {
    const same = (typeof token.bool === 'boolean' && typeof cur.answerInline.bool === 'boolean' && token.bool === cur.answerInline.bool)
      || (Number.isInteger(token.index) && Number.isInteger(cur.answerInline.index) && token.index === cur.answerInline.index);
    if (!same) cur.warnings.push('题内出现多个不同答案，取第一个');
    return;
  }
  cur.answerInline = token;
  if (token.multi) cur.warnings.push('多选答案只取第一个');
}

function applyOptionMarks(cur, marks) {
  for (const mark of marks) {
    const idx = OPTION_LETTERS.indexOf(mark.letter);
    if (idx < 0) continue;
    const text = cleanOptionText(mark.text);
    if (cur.optSeen.has(mark.letter)) {
      if (text) {
        cur.options[idx] = cur.options[idx] ? cur.options[idx] + ' ' + text : text;
      }
      cur.warnings.push('选项 ' + mark.letter + ' 重复出现');
    } else {
      cur.options[idx] = text;
      cur.optSeen.add(mark.letter);
      if (!text) cur.warnings.push('选项 ' + mark.letter + ' 内容为空');
    }
    cur.lastOpt = idx;
  }
}

// 处理一行正文：先抽答案 / 解析 / 考点 / 难度，再判断是选项还是题干。
function processContent(text, cur, state, isStartLine) {
  const src = String(text == null ? '' : text);
  const segments = splitFieldSegments(src);
  const textParts = [];

  for (const seg of segments) {
    if (seg.kind === 'text') {
      if (seg.value) textParts.push(seg.value);
      continue;
    }
    const value = String(seg.value == null ? '' : seg.value).trim();
    if (seg.kind === 'answer') {
      // 解析版常见「【答案】1. D 2. B 3. D」这种一组题共用一个答案段。
      const pairs = scanPairs(value);
      if (pairs.length >= 2) {
        const page = cur && cur.page ? cur.page : 1;
        pairs.forEach((pair) => {
          state.multiAnswers.push({ num: pair.num, token: pair.token, page, sectionType: cur && cur.sectionType });
        });
        state.fieldMode = null;
        continue;
      }
      const token = answerTokenFromValue(value);
      if (token) applyAnswerToken(cur, token);
      else if (value) cur.warnings.push('答案无法识别：' + value.slice(0, 20));
      state.fieldMode = null;
    } else if (seg.kind === 'why') {
      if (value) cur.whyLines.push(value);
      state.fieldMode = 'why';
    } else if (seg.kind === 'hint') {
      if (value) cur.hintLines.push(value);
      state.fieldMode = 'hint';
    } else if (seg.kind === 'level') {
      const level = parseLevelText(value);
      if (level) cur.level = level;
      state.fieldMode = null;
    }
  }

  const plain = normalizeKeepTabs(textParts.join(' '));
  if (!plain) return;

  const marks = splitOptions(plain);
  if (marks.length) {
    const startOffset = marks[0].start;
    const prefix = plain.slice(0, startOffset).trim();
    const startsWithMark = prefix === '';
    const expected = OPTION_LETTERS[cur.optSeen.size] || null;
    const singleOk = marks.length >= 2 || (expected != null && marks[0].letter === expected);
    const initialOk = isStartLine ? (marks.length >= 2 || cur.optSeen.size > 0) : true;

    if (startsWithMark && singleOk && initialOk) {
      applyOptionMarks(cur, marks);
      state.fieldMode = null;
      return;
    }
    if (marks.length >= 2 && prefix && (cur.optSeen.size > 0 || isStartLine)) {
      // 一行里「题干 + A．… B．…」
      cur.stemLines.push(prefix);
      applyOptionMarks(cur, marks);
      state.fieldMode = null;
      return;
    }
  }

  if (state.fieldMode === 'why') {
    cur.whyLines.push(plain);
    return;
  }
  if (state.fieldMode === 'hint') {
    cur.hintLines.push(plain);
    return;
  }
  if (!isStartLine && cur.lastOpt >= 0 && cur.optSeen.size > 0) {
    // 多行选项的续行。解析版常在选项后紧跟「由图可知…」「故选…」，
    // 这类分析文字不能并进选项，转入解析。
    const looksAnalysis = /^(由图|读图|结合材料|分析可知|由此可知|综上所述|因此|所以|故选|故答案|答案|解析|分析|对于选项|【详解】|【分析】)/.test(plain)
      || /故选/.test(plain);
    if (cur.whyLines.length || looksAnalysis) {
      cur.whyLines.push(plain);
      return;
    }
    const idx = cur.lastOpt;
    cur.options[idx] = cur.options[idx] ? cur.options[idx] + ' ' + plain : plain;
    return;
  }
  cur.stemLines.push(plain);
}

// ---------- block 展开成按行 unit ----------
function expandBlocks(blocks) {
  const units = [];
  const list = Array.isArray(blocks) ? blocks : [];
  for (const block of list) {
    if (!block || typeof block !== 'object') continue;
    const text = String(block.text == null ? '' : block.text);
    const images = Array.isArray(block.images) ? block.images.filter(Boolean) : [];
    const page = Number(block.page) || 1;
    const lines = text.split(/\r\n|\r|\n/);
    if (!lines.length) lines.push('');
    let target = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].trim()) { target = i; break; }
    }
    for (let i = 0; i < lines.length; i += 1) {
      units.push({ text: lines[i], images: i === target ? images : [], page });
    }
  }
  return units;
}

// ---------- 卷尾答案区 ----------
function parseAnswerSequence(text) {
  const out = [];
  const src = String(text == null ? '' : text);
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    const two = src.slice(i, i + 2);
    if (two === '正确' || two === '错误') {
      out.push(two);
      i += 2;
      continue;
    }
    if (/[A-Da-d√×对错TF]/.test(ch)) {
      out.push(ch);
      i += 1;
      continue;
    }
    break;
  }
  return out;
}

function scanPairs(text) {
  const out = [];
  PAIR_RE.lastIndex = 0;
  let m;
  const src = String(text == null ? '' : text);
  while ((m = PAIR_RE.exec(src))) {
    const num = Number(m[1]);
    const token = normalizeAnswerRaw(m[2]);
    if (num >= 1 && num <= MAX_QUESTION_NUMBER && token) {
      out.push({ num, token, end: PAIR_RE.lastIndex });
    }
    if (PAIR_RE.lastIndex === m.index) PAIR_RE.lastIndex = m.index + 1;
  }
  return out;
}

function extractFields(text) {
  const out = { answer: null, why: '', hint: '', level: null };
  for (const seg of splitFieldSegments(text)) {
    if (seg.kind === 'text') continue;
    const value = String(seg.value == null ? '' : seg.value).trim();
    if (seg.kind === 'answer') {
      if (!out.answer) out.answer = answerTokenFromValue(value);
    } else if (seg.kind === 'why') {
      if (value) out.why = out.why ? out.why + ' ' + value : value;
    } else if (seg.kind === 'hint') {
      if (value) out.hint = out.hint ? out.hint + ' ' + value : value;
    } else if (seg.kind === 'level') {
      out.level = out.level || parseLevelText(value);
    }
  }
  return out;
}

function putAnswer(map, num, token, extra, page, sectionType) {
  const key = (sectionType ? sectionType + ':' : '') + num;
  const answer = token || null;
  if (!map.has(key)) {
    map.set(key, {
      answer: answer,
      why: extra && extra.why ? extra.why : '',
      hint: extra && extra.hint ? extra.hint : '',
      level: extra && extra.level ? extra.level : null,
      page: page || 1
    });
    return;
  }
  const entry = map.get(key);
  if (!entry.answer && answer) entry.answer = answer;
  if (extra && extra.why) entry.why = entry.why ? entry.why + ' ' + extra.why : extra.why;
  if (extra && extra.hint) entry.hint = entry.hint ? entry.hint + ' ' + extra.hint : extra.hint;
  if (extra && extra.level && !entry.level) entry.level = extra.level;
}

function parseAnswerSection(lines) {
  const map = new Map();
  const warnings = [];
  let lastKey = null;
  let sectionType = null;

  for (const item of lines) {
    const text = String(item && item.text != null ? item.text : '').trim();
    if (!text) continue;
    if (isPageNoise(text)) continue;
    if (isAnswerHeading(text)) continue;
    const heading = detectTypeHeading(text);
    if (heading) {
      sectionType = heading;
      lastKey = null;
      continue;
    }
    if (/^(题号|序号)/.test(text) && !/\d/.test(text)) continue;

    const range = text.match(/^(\d{1,3})\s*[-—–~～至]\s*(\d{1,3})\s*[:：]?\s*(.+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      const seq = parseAnswerSequence(range[3]);
      if (start >= 1 && end >= start && end <= MAX_QUESTION_NUMBER && seq.length) {
        const count = Math.min(seq.length, end - start + 1);
        for (let i = 0; i < count; i += 1) {
          const token = normalizeAnswerRaw(seq[i]);
          if (token) putAnswer(map, start + i, token, null, item.page, sectionType);
        }
        lastKey = (sectionType ? sectionType + ':' : '') + (start + count - 1);
        if (seq.length !== end - start + 1) {
          warnings.push('答案区「' + text.slice(0, 16) + '」的题号与答案数量不一致');
        }
      }
      continue;
    }

    const pairs = scanPairs(text);
    if (pairs.length >= 2) {
      for (const pair of pairs) {
        putAnswer(map, pair.num, pair.token, null, item.page, sectionType);
      }
      lastKey = (sectionType ? sectionType + ':' : '') + pairs[pairs.length - 1].num;
      continue;
    }

    if (pairs.length === 1) {
      const pair = pairs[0];
      const rest = text.slice(pair.end);
      const extra = extractFields(rest);
      putAnswer(map, pair.num, pair.token, extra, item.page, sectionType);
      lastKey = (sectionType ? sectionType + ':' : '') + pair.num;
      continue;
    }

    const single = text.match(/^(\d{1,3})\s*[.．、)）:：]?\s*(.+)$/);
    if (single) {
      const num = Number(single[1]);
      if (num >= 1 && num <= MAX_QUESTION_NUMBER) {
        const rest = single[2];
        const extra = extractFields(rest);
        const token = extra.answer || answerTokenFromValue(rest);
        putAnswer(map, num, token, extra, item.page, sectionType);
        lastKey = (sectionType ? sectionType + ':' : '') + num;
      }
      continue;
    }

    // 没有题号的续行，挂到最近一道题的解析
    if (lastKey && map.has(lastKey)) {
      const entry = map.get(lastKey);
      entry.why = entry.why ? entry.why + ' ' + text : text;
    }
  }

  return { map, warnings };
}

// ---------- 题型与最终组装 ----------
// 卷尾答案可能按「判断题 / 选择题」分节，两节题号都从 1 开始；
// 先按当前题所在小节找，找不到再退回不分节的题号。
function tailEntry(state, cur) {
  const map = state.tailMap;
  const num = String(cur.number);
  const scoped = cur.sectionType ? cur.sectionType + ':' + num : '';
  if (scoped && map.has(scoped)) return map.get(scoped);
  if (map.has(num)) return map.get(num);
  const matches = [];
  for (const key of map.keys()) {
    if (key.endsWith(':' + num)) matches.push(key);
  }
  return matches.length === 1 ? map.get(matches[0]) : null;
}

function inferKind(cur, stem, state) {
  if (state.defaultType !== 'auto') return state.defaultType;

  const filled = cur.options.filter((t) => String(t || '').trim()).length;
  if (filled >= 2 || (cur.optSeen && cur.optSeen.size >= 2)) return 'choice';
  if (cur.sectionType === 'judge') return 'judge';
  if (cur.sectionType === 'choice') return 'choice';

  const tail = tailEntry(state, cur);
  const tailToken = tail ? tail.answer : null;
  if (cur.answerInline && Number.isInteger(cur.answerInline.index)) return 'choice';
  if (tailToken && Number.isInteger(tailToken.index)) return 'choice';
  if (cur.answerInline && typeof cur.answerInline.bool === 'boolean') return 'judge';
  if (tailToken && typeof tailToken.bool === 'boolean') return 'judge';
  if (/(判断|正确|错误|对错|正误)/.test(stem)) return 'judge';
  return 'unknown';
}

function pickAnswerToken(cur, kind, state) {
  const inline = cur.answerInline;
  const tail = tailEntry(state, cur);
  const tailToken = tail ? tail.answer : null;
  if (state.mode === 'inline') return inline;
  if (state.mode === 'tail') return tailToken;
  return inline || tailToken || null;
}

function buildQuestion(cur, state) {
  let stem = normalizeSpace(cur.stemLines.join(' '));
  let bracketToken = null;

  // 题干末尾（√）（×）也当作判断题答案
  const tailBracket = stem.match(/[（(]\s*(√|×|正确|错误|对|错|T|F)\s*[)）]\s*$/i);
  if (tailBracket) {
    bracketToken = normalizeAnswerRaw(tailBracket[1]);
    stem = stem.slice(0, tailBracket.index).trim();
  }
  const headBracket = stem.match(/^[（(]\s*(√|×|正确|错误|对|错|T|F)\s*[)）]\s*/i);
  if (!bracketToken && headBracket) {
    bracketToken = normalizeAnswerRaw(headBracket[1]);
    stem = stem.slice(headBracket[0].length).trim();
  }
  if (bracketToken && !cur.answerInline) cur.answerInline = bracketToken;

  const kind = inferKind(cur, stem, state);
  const warnings = cur.warnings.slice();
  const token = pickAnswerToken(cur, kind, state);

  let answer = null;
  let answerRaw = token && token.raw ? String(token.raw) : '';

  if (kind === 'judge') {
    if (token && typeof token.bool === 'boolean') answer = token.bool;
    else if (token) warnings.push('答案格式与判断题不匹配，已忽略');
  } else if (kind === 'choice') {
    if (token && Number.isInteger(token.index)) answer = token.index;
    else if (token) warnings.push('答案格式与选择题不匹配，已忽略');
  } else {
    answer = null;
  }

  if (token && token.multi && kind === 'choice') warnings.push('多选答案只取第一个');

  let why = normalizeSpace(cur.whyLines.join(' '));
  let hint = normalizeSpace(cur.hintLines.join(' '));
  let level = cur.level;
  const tail = tailEntry(state, cur);
  if (tail) {
    if (!why && tail.why) why = tail.why;
    if (!hint && tail.hint) hint = tail.hint;
    if (!level && tail.level) level = tail.level;
  }
  if (!level) level = state.defaultLevel;

  const options = kind === 'choice'
    ? cur.options.map((t) => normalizeSpace(t))
    : ['', '', '', ''];

  if (kind === 'choice') {
    const filled = options.filter((t) => t).length;
    if (filled < 4) warnings.push('选项不足 4 个（当前 ' + filled + ' 个）');
    if (Number.isInteger(answer) && !options[answer]) {
      warnings.push('答案 ' + OPTION_LETTERS[answer] + ' 对应的选项为空');
    }
  }
  if (kind !== 'judge' && kind !== 'choice') {
    warnings.push('无法判断是判断题还是选择题');
  }
  if (answer === null) warnings.push('未识别到答案');

  const seen = new Set();
  const images = [];
  for (const img of cur.images) {
    if (!img || !img.dataUrl) continue;
    const key = (img.name || '') + '|' + (img.size || 0) + '|' + img.dataUrl.length;
    if (seen.has(key)) continue;
    seen.add(key);
    images.push(img);
  }
  if (images.length > 30) warnings.push('本题配图超过 30 张，已保留前 30 张');
  const keptImages = images.slice(0, 30);

  if (!stem && !keptImages.length) return null;
  if (!stem) warnings.push('题干为空');

  return {
    kind,
    number: String(cur.number),
    q: stem,
    options,
    answer,
    answerRaw,
    why,
    hint,
    level,
    images: keptImages,
    warnings: uniqueStrings(warnings),
    page: cur.page || 1
  };
}

// 有些试卷的 A 选项没有 A． 标记，但下一行就是 B．，这里补出 A．。
function prefillMissingOptionLabels(units) {
  for (let i = 0; i < units.length; i += 1) {
    const text = String(units[i].text == null ? '' : units[i].text).trim();
    if (!text) continue;
    if (/^[A-Da-d][.．、)）:：\t]/.test(text)) continue;
    if (detectQuestionStart(text, null) || detectTypeHeading(text) || isAnswerHeading(text)) continue;
    if (/[（(]\s*[)）]\s*$/.test(text)) continue;
    if (text.length < 2 || text.length > 200) continue;
    let next = '';
    for (let j = i + 1; j < units.length; j += 1) {
      const value = String(units[j].text == null ? '' : units[j].text).trim();
      if (!value) continue;
      next = value;
      break;
    }
    if (/^B[.．、)）:：\t]/.test(next)) units[i].text = 'A．' + text;
  }
}

// ---------- 主流程 ----------
function parseQuestionsCore(blocks, options) {
  const opts = options || {};
  const state = {
    mode: ['auto', 'inline', 'tail'].includes(opts.mode) ? opts.mode : 'auto',
    defaultType: ['auto', 'judge', 'choice'].includes(opts.defaultType) ? opts.defaultType : 'auto',
    defaultLevel: [1, 2, 3].includes(Number(opts.defaultLevel)) ? Number(opts.defaultLevel) : 2,
    current: null,
    drafts: [],
    pendingImages: [],
    sectionType: null,
    fieldMode: null,
    inAnswer: false,
    inSkip: false,
    answerLines: [],
    answerPage: null,
    multiAnswers: [],
    seenNumbers: new Set(),
    lastNumber: 0,
    tailMap: new Map()
  };
  const warnings = [];

  function finalizeCurrent() {
    if (!state.current) return;
    state.drafts.push(state.current);
    state.current = null;
  }

  function isQuestionStartUnit(unit) {
    const value = String(unit && unit.text != null ? unit.text : '').trim();
    if (!value) return false;
    if (detectTypeHeading(value) || isAnswerHeading(value)) return false;
    return !!detectQuestionStart(value);
  }

  // 图片单独成段、且后面第一个非空段落就是题号时，图片属于下一题。
  function imageBelongsToNext(units, index) {
    for (let i = index + 1; i < units.length; i += 1) {
      if (!String(units[i].text == null ? '' : units[i].text).trim()) continue;
      return isQuestionStartUnit(units[i]);
    }
    return false;
  }

  function consumeUnit(unit, units, index) {
    const text = String(unit.text == null ? '' : unit.text);
    const trimmed = text.trim();
    const images = Array.isArray(unit.images) ? unit.images : [];

    if (trimmed && isPageNoise(trimmed)) return;

    // 卷首「1.本试卷共6页……」等须知不是题目，直接跳过，不占用题号。
    if (trimmed && isInstructionNoise(trimmed)) return;

    if (state.inAnswer) {
      if (trimmed) state.answerLines.push({ text, page: unit.page });
      return;
    }

    if (!trimmed) {
      if (images.length) {
        // 当前题还没填选项时，紧随题干的图片通常是本题的结构图或选项图，
        // 不能因为下一段是下一题就挂到下一题去。
        const currentOpen = state.current
          && (state.current.optSeen.size === 0 || state.current.options.filter((x) => String(x || '').trim()).length === 0);
        if (currentOpen) state.current.images.push(...images);
        else if (imageBelongsToNext(units || [], index)) state.pendingImages.push(...images);
        else if (state.current) state.current.images.push(...images);
        else state.pendingImages.push(...images);
      }
      return;
    }

    const typeHeading = detectTypeHeading(trimmed);
    if (typeHeading) {
      finalizeCurrent();
      state.sectionType = typeHeading;
      state.inSkip = false;
      state.fieldMode = null;
      state.lastNumber = 0;
      if (images.length) state.pendingImages.push(...images);
      return;
    }

    if (isAnswerHeading(trimmed)) {
      finalizeCurrent();
      state.inAnswer = true;
      state.inSkip = false;
      state.answerPage = state.answerPage || unit.page || 1;
      return;
    }

    if (detectSkipHeading(trimmed)) {
      finalizeCurrent();
      state.inSkip = true;
      state.sectionType = null;
      state.fieldMode = null;
      return;
    }
    if (state.inSkip) return;

    let start = detectQuestionStart(text, state.lastNumber + 1);
    // 有些真题只写年份来源、不写题号；上一题选项已齐且本行是「下列关于…( )」时，
    // 按连续题号补出一题，避免整题并进上一题。
    if (!start && state.current && state.lastNumber > 0 && !/^[A-Da-d][.．、)）:：]/.test(trimmed)) {
      const yearStart = /^[（(]\s*(?:19|20)\d{2}\s*[·・.]/.test(trimmed);
      const stemCue = state.current.optSeen.size >= 2
        && /[（(]\s*[)）]\s*$/.test(trimmed)
        && /(下列|关于|有关|说法|叙述|正确|错误|不正确|共面|共线)/.test(trimmed);
      if (yearStart || stemCue) start = { number: String(state.lastNumber + 1), rest: trimmed };
    }
    if (start) {
      finalizeCurrent();
      state.lastNumber = Number(start.number);
      const cur = createDraft(start.number, unit.page, state.sectionType);
      const numberKey = (state.sectionType || '') + ':' + start.number;
      if (state.seenNumbers.has(numberKey)) {
        cur.warnings.push('题号 ' + start.number + ' 重复出现');
      }
      state.seenNumbers.add(numberKey);
      if (state.pendingImages.length) {
        cur.images.push(...state.pendingImages);
        state.pendingImages = [];
      }
      if (images.length) cur.images.push(...images);
      state.current = cur;
      state.fieldMode = null;
      processContent(start.rest, cur, state, true);
      return;
    }

    if (!state.current) {
      if (images.length) state.pendingImages.push(...images);
      return;
    }
    if (images.length) state.current.images.push(...images);
    processContent(text, state.current, state, false);
  }

  const units = expandBlocks(blocks);
  prefillMissingOptionLabels(units);
  for (let i = 0; i < units.length; i += 1) consumeUnit(units[i], units, i);
  finalizeCurrent();

  const answerResult = parseAnswerSection(state.answerLines);
  // 解析版的「【答案】1. D 2. B」先存进 multiAnswers，再并进卷尾答案表。
  for (const item of state.multiAnswers) {
    const scoped = item.sectionType ? item.sectionType + ':' + item.num : '';
    const key = scoped && !answerResult.map.has(scoped) ? scoped : String(item.num);
    if (!answerResult.map.has(key)) {
      answerResult.map.set(key, {
        answer: item.token,
        why: '',
        hint: '',
        level: null,
        page: item.page || 1
      });
    }
  }
  state.tailMap = answerResult.map;
  warnings.push(...answerResult.warnings);

  const questions = [];
  for (const cur of state.drafts) {
    const question = buildQuestion(cur, state);
    if (question) questions.push(question);
  }

  if (!questions.length) {
    warnings.push('没有识别到题目，请检查题号是否为 1. / 1、/ 第 1 题 等格式');
  }
  if (state.inAnswer && !answerResult.map.size) {
    warnings.push('检测到答案区，但没有解析出答案');
  }

  return {
    questions,
    warnings: uniqueStrings(warnings),
    answers: state.multiAnswers.slice(),
    answerSection: {
      found: state.inAnswer,
      count: answerResult.map.size,
      page: state.inAnswer ? (state.answerPage || null) : null
    }
  };
}

// ---------- 重复小节：题目区 + 文末答案区 ----------
// 很多复习资料会把「真题演练 / 题型突破 / 题型特训」先写一遍题目，
// 文末再用同名小节写答案。这里按小节切分，避免答案段被当成新题目。
function normalizeHeadingKey(text) {
  return String(text == null ? '' : text)
    .replace(/^【\s*/, '')
    .replace(/\s*】$/, '')
    .replace(/^[一二三四五六七八九十百零\d]+\s*[、.．]\s*/, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/[\s\u3000•·・:：、，,。.;；!！?？]+/g, '')
    .trim();
}

function isSectionHeadingLine(text) {
  const raw = String(text == null ? '' : text).trim();
  if (!raw || raw.length > 60) return false;
  if (/^【\s*(答案|解析|详解|分析|解答|小问\s*\d+\s*详解)\s*】$/.test(raw)) return false;
  if (/^【[^】]{1,48}】$/.test(raw)) return true;
  if (/^第\s*[ⅠⅡI]+\s*卷/.test(raw)) return true;
  const s = stripHeadingPrefix(raw);
  if (!s || s.length > 26) return false;
  if (detectTypeHeading(raw)) return true;
  if (/^(非选择题|填空题|实验题|有机合成题|综合题)/.test(s)) return true;
  return /^(真题演练|题型突破|题型特训|基础巩固|能力提升|综合训练|课后作业|随堂练习|参考答案|答案与解析|答案|重温知识|微点拨|知识梳理|考点突破|方法总结|易错提醒)([•·・].*)?$/.test(s);
}

// 没有「参考答案」标题的答案卷尾：题号 + 选项字母，下一段是【详解】。
// 也支持一行多对：「1．C 2．B 3．C」。
function isBareAnswerStart(text, nextText) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return false;
  const pairs = scanPairs(s);
  if (!pairs.length) return false;
  const stripped = s
    .replace(/\d{1,3}\s*[.．、)）:：]?\s*(正确|错误|√|×|对|错|T|F|[A-Da-d])(?![A-Za-z0-9])/g, '')
    .replace(/[\s,，;；、。.．]+/g, '');
  if (stripped) return false;
  return pairs.length >= 2 || /^【?\s*(详解|解析|分析|解答)/.test(String(nextText == null ? '' : nextText).trim());
}

function splitSections(blocks) {
  const sections = [];
  let current = { index: 0, heading: '', key: '', blocks: [] };
  const list = Array.isArray(blocks) ? blocks : [];
  for (let i = 0; i < list.length; i += 1) {
    const block = list[i];
    if (!block || typeof block !== 'object') continue;
    const text = String(block.text == null ? '' : block.text).trim();
    if (!text) {
      current.blocks.push(block);
      continue;
    }
    let nextText = '';
    for (let j = i + 1; j < list.length; j += 1) {
      const value = String(list[j] && list[j].text == null ? '' : list[j].text).trim();
      if (value) { nextText = value; break; }
    }
    const heading = isSectionHeadingLine(text);
    // 只在进入答案卷尾的第一条时切一刀，后面的 2．B、3．C 不再逐条切节。
    const bareAnswer = !heading && current.key !== '答案区' && isBareAnswerStart(text, nextText);
    if (heading || bareAnswer) {
      if (current.blocks.length) sections.push(current);
      current = {
        index: sections.length,
        heading: heading ? text : '答案区',
        key: heading ? normalizeHeadingKey(text) : '答案区',
        blocks: [block]
      };
      continue;
    }
    current.blocks.push(block);
  }
  if (current.blocks.length) sections.push(current);
  return sections;
}

function sectionStats(blocks) {
  const units = expandBlocks(blocks);
  let options = 0;
  let answerEntries = 0;
  let bareAnswers = 0;
  let brackets = 0;
  let numbered = 0;
  for (const unit of units) {
    const text = String(unit.text == null ? '' : unit.text).trim();
    if (!text || isPageNoise(text) || isInstructionNoise(text)) continue;
    if (/^[A-Da-d][.．、)）:：\t]/.test(text)) options += 1;
    if (/^\d{1,3}\s*(?:[.．、)）:：]\s*)?(?:【\s*答案\s*】|答案\s*[:：]?|(?:[A-Da-d])(?:\s*[。.．])?\s*(?:解析|【解析】|详解|分析|解答))/.test(text)) answerEntries += 1;
    if (/^\d{1,3}\s*[.．、)）]\s*[A-Da-d]\s*$/.test(text)) {
      answerEntries += 1;
      bareAnswers += 1;
    }
    if (/^\d{1,3}\s*[-—–~～至]\s*\d{1,3}\s*[:：]?\s*[A-Da-d√×对错TF\s]+$/.test(text)) answerEntries += 1;
    if (/^\s*\d{1,3}/.test(text) && scanPairs(text).length >= 2) {
      answerEntries += 1;
      bareAnswers += 1;
    }
    if (/[（(]\s*[)）]/.test(text) && text.length > 8) brackets += 1;
    if (detectQuestionStart(text, null)) numbered += 1;
  }
  return { options, answerEntries, bareAnswers, brackets, numbered };
}

function classifySection(section) {
  if (/重温知识|微点拨|知识梳理|方法总结|易错提醒|考点突破/.test(section.key || '')) return 'other';
  if (/非选择题|第\s*(?:Ⅱ|II)\s*卷|填空题|解答题|计算题|证明题|实验题|综合题|应用题|作文/.test(section.heading || '')) return 'other';
  const stats = sectionStats(section.blocks);
  if (stats.bareAnswers >= 2 || section.key === '答案区') return 'answers';
  if (stats.options >= 2 || stats.brackets >= 2) return 'questions';
  if (stats.answerEntries >= 2) return 'answers';
  // 判断题没有选项，靠连续题号识别题目区；放在答案判断之后，避免把「1．B。解析」当成题目。
  if (stats.numbered >= 2 && stats.bareAnswers === 0) return 'questions';
  return 'other';
}

function makeAnswerEntry(num, raw, rest, page) {
  const token = normalizeAnswerRaw(raw);
  if (!token) return null;
  let why = stripWhyMarker(String(rest == null ? '' : rest).trim());
  let hint = '';
  let level = null;
  const fields = extractFields(why);
  if (fields.why) why = fields.why;
  if (fields.hint) hint = fields.hint;
  if (fields.level) level = fields.level;
  if (/^[。.．、:：\s]+/.test(why)) why = why.replace(/^[。.．、:：\s]+/, '');
  return {
    num: Number(num),
    token,
    raw: token.raw || String(raw || ''),
    why,
    hint,
    level,
    page: page || 1
  };
}

function stripWhyMarker(text) {
  return String(text == null ? '' : text)
    .replace(/^【?\s*(解析|详解|分析|解答|答案)\s*】?\s*[:：]?\s*/, '')
    .trim();
}

function matchAnswerEntry(text) {
  const src = String(text == null ? '' : text).trim();
  if (!src) return null;
  const A = '([A-Da-d]|正确|错误|√|×|对|错|T|F|TRUE|true|FALSE|false)';
  let m = src.match(new RegExp('^(\\d{1,3})\\s*[.．、)）:：]?\\s*【\\s*答案\\s*】\\s*' + A + '\\s*[。.．、]?\\s*(.*)$'));
  if (m) return makeAnswerEntry(m[1], m[2], m[3]);
  m = src.match(new RegExp('^(\\d{1,3})\\s*[.．、)）:：]?\\s*答案\\s*[:：]?\\s*' + A + '\\s*[。.．、]?\\s*(.*)$'));
  if (m) return makeAnswerEntry(m[1], m[2], m[3]);
  m = src.match(new RegExp('^(\\d{1,3})\\s*[.．、)）]\\s*' + A + '\\s*[。.．、]?\\s*(.*)$'));
  if (m) return makeAnswerEntry(m[1], m[2], m[3]);
  return null;
}

function parseAnswerBlocks(blocks) {
  const units = expandBlocks(blocks);
  const map = new Map();
  let current = null;
  for (const unit of units) {
    const text = String(unit.text == null ? '' : unit.text).trim();
    if (!text || isPageNoise(text)) continue;
    if (isSectionHeadingLine(text) || detectTypeHeading(text) || isAnswerHeading(text)) continue;

    // 答案速查：1-5 ABCDA / 1.A 2.B 3.C
    const range = text.match(/^(\d{1,3})\s*[-—–~～至]\s*(\d{1,3})\s*[:：]?\s*(.+)$/);
    if (range) {
      const start = Number(range[1]);
      const seq = parseAnswerSequence(range[3]);
      if (start >= 1 && seq.length) {
        seq.forEach((raw, i) => {
          const token = normalizeAnswerRaw(raw);
          if (token) map.set(String(start + i), { answer: token, raw: token.raw || raw, why: '', hint: '', level: null, page: unit.page || 1 });
        });
        current = null;
        continue;
      }
    }
    if (/^\s*\d{1,3}/.test(text)) {
      const pairs = scanPairs(text);
      if (pairs.length >= 2) {
        for (const pair of pairs) {
          map.set(String(pair.num), { answer: pair.token, raw: pair.token.raw || '', why: '', hint: '', level: null, page: unit.page || 1 });
        }
        current = null;
        continue;
      }
    }

    const entry = matchAnswerEntry(text);
    if (entry) {
      current = {
        answer: entry.token,
        raw: entry.raw,
        why: entry.why || '',
        hint: entry.hint || '',
        level: entry.level || null,
        page: unit.page || 1
      };
      if (!map.has(String(entry.num))) map.set(String(entry.num), current);
      continue;
    }
    if (!current) continue;
    const plain = stripWhyMarker(text);
    if (!/[A-Za-z0-9\u4e00-\u9fa5]/.test(plain)) continue;
    if (/^(考点|知识点|【考点】|【知识点】)/.test(plain)) {
      current.hint = current.hint ? current.hint + ' ' + plain : plain.replace(/^【|】$/g, '');
      continue;
    }
    if (/^难度/.test(plain)) {
      current.level = parseLevelText(plain) || current.level;
      continue;
    }
    current.why = current.why ? current.why + ' ' + plain : plain;
  }
  return { map };
}

function applyAnswerEntry(question, entry) {
  if (!question || !entry) return false;
  const token = entry.answer;
  if (token) {
    if (typeof token.bool === 'boolean') {
      const filled = question.options.filter((x) => String(x || '').trim()).length;
      if (question.kind !== 'choice' || filled < 2) {
        question.kind = 'judge';
        question.answer = token.bool;
        question.answerRaw = token.raw || '';
      }
    } else if (Number.isInteger(token.index)) {
      question.kind = 'choice';
      question.answer = token.index;
      question.answerRaw = token.raw || '';
    }
  }
  if (!question.why && entry.why) question.why = entry.why;
  if (!question.hint && entry.hint) question.hint = entry.hint;
  if (!question.level && entry.level) question.level = entry.level;
  question.warnings = (question.warnings || []).filter((w) => !/未识别到答案|无法判断是判断题还是选择题|答案格式与/.test(w));
  if (question.kind === 'choice') {
    const filled = question.options.filter((x) => String(x || '').trim()).length;
    if (filled < 4 && !question.warnings.some((w) => /选项不足/.test(w))) {
      question.warnings.push('选项不足 4 个（当前 ' + filled + ' 个）');
    }
  }
  return true;
}

function deriveDocHint(blocks) {
  const list = Array.isArray(blocks) ? blocks : [];
  for (const block of list) {
    const text = normalizeSpace(block && block.text);
    if (!text || isSectionHeadingLine(text)) continue;
    const cleaned = text
      .replace(/^微专题\s*\d+\s*[：:]\s*/, '')
      .replace(/[。.]$/, '')
      .trim();
    if (cleaned.length >= 4 && cleaned.length <= 60) return cleaned;
    return '';
  }
  return '';
}

function fillHintFromDoc(question, docHint) {
  if (!question || question.hint) return false;
  const m = String(question.why || '').match(/(?:本题(?:主要)?考查|考查)([^。；;]{4,40})/);
  if (m) {
    const value = m[1].replace(/^[:：\s]+/, '').trim();
    if (value) {
      question.hint = '本题考查' + value;
      return true;
    }
  }
  if (docHint) {
    question.hint = '本题考查' + docHint;
    return true;
  }
  return false;
}

function parseSectioned(sections, options) {
  const warnings = [];
  const docHint = deriveDocHint(sections.length ? sections[0].blocks : []);
  const questionSections = sections.filter((s) => s.type === 'questions');
  const answerSections = sections.filter((s) => s.type === 'answers');
  const answerByQuestion = new Map();
  const usedAnswers = new Set();

  for (const answerSection of answerSections) {
    let target = questionSections.find((q) => !answerByQuestion.has(q) && q.key && q.key === answerSection.key);
    if (!target) {
      const unpaired = questionSections.filter((q) => !answerByQuestion.has(q));
      if (unpaired.length === 1) target = unpaired[0];
    }
    if (target) {
      answerByQuestion.set(target, answerSection);
      usedAnswers.add(answerSection);
    } else {
      warnings.push('答案区「' + (answerSection.heading || '未命名') + '」没有找到对应的题目区');
    }
  }

  const questions = [];
  let appliedAnswers = 0;
  let hintFilled = 0;

  for (const section of questionSections) {
    const core = parseQuestionsCore(section.blocks, { ...options, mode: 'inline' });
    warnings.push(...core.warnings);
    const extraAnswers = new Map();
    (core.answers || []).forEach((item) => {
      const key = String(item.num);
      if (!extraAnswers.has(key)) extraAnswers.set(key, item.token);
    });
    const answerSection = answerByQuestion.get(section);
    const answerResult = answerSection ? parseAnswerBlocks(answerSection.blocks) : { map: new Map() };
    const answerMap = answerResult.map;
    const kept = [];
    for (const question of core.questions) {
      const entry = answerMap.get(question.number);
      const willResolve = Boolean(entry && entry.answer && (entry.answer.index != null || entry.answer.bool != null));
      if (question.kind === 'unknown' && question.options.filter((x) => String(x || '').trim()).length === 0 && !willResolve && question.answer === null) {
        warnings.push((section.heading || '题目区') + ' 第 ' + question.number + ' 条无法判断题型，已跳过');
        continue;
      }
      if (entry) {
        applyAnswerEntry(question, entry);
        appliedAnswers += 1;
      } else if (extraAnswers.has(question.number)) {
        applyAnswerEntry(question, { answer: extraAnswers.get(question.number) });
        appliedAnswers += 1;
      } else if (answerSection) {
        question.warnings.push('答案区未找到本题答案');
        warnings.push((answerSection.heading || '答案区') + ' 第 ' + question.number + ' 题没有找到答案');
      }
      if (!question.hint && fillHintFromDoc(question, docHint)) hintFilled += 1;
      question.warnings = uniqueStrings(question.warnings || []);
      kept.push(question);
    }
    for (const num of answerMap.keys()) {
      if (!kept.some((q) => q.number === num)) {
        warnings.push((answerSection.heading || '答案区') + ' 第 ' + num + ' 题有答案但题目区没有对应题号');
      }
    }
    questions.push(...kept);
  }

  for (const answerSection of answerSections) {
    if (!usedAnswers.has(answerSection)) {
      warnings.push('答案区「' + (answerSection.heading || '未命名') + '」未能匹配题目区');
    }
  }
  if (hintFilled) {
    warnings.push('有 ' + hintFilled + ' 题的知识点提示按文档标题自动补全，请逐题核对');
  }
  return {
    questions,
    warnings: uniqueStrings(warnings),
    answerSection: {
      found: answerSections.length > 0,
      count: appliedAnswers,
      page: null
    }
  };
}

function finalizeResult(result) {
  const source = result && typeof result === 'object' ? result : { questions: [], warnings: [] };
  const all = Array.isArray(source.questions) ? source.questions : [];
  let kept = [];
  let dropped = 0;
  for (const question of all) {
    const stem = String(question && question.q || '').trim();
    if (stem.length < 4
      || /^(?:答案|案)\s*】/.test(stem)
      || /^【\s*(答案|解析|详解)\s*】/.test(stem)
      || /^答案\s*[:：]/.test(stem)
      || /^[（(]\s*\d{1,2}\s*[）)]/.test(stem)) {
      dropped += 1;
      continue;
    }
    kept.push(question);
  }
  // 解析版文档常把「答案 + 小问」排成正文，没有真正的题干。
  // 当跳过的碎片比保留的还多时，只留下像选择题的题干。
  if (dropped > kept.length) {
    const choiceCue = /(下列|关于|有关).{0,50}(的是|正确|错误|说法|叙述|方程式|顺序|性质|用途|实验|结构|离子|分子|反应)|(正确的是|错误的是|不正确的是|说法正确|说法错误)/;
    kept = kept.filter((q) => {
      const stem = String(q && q.q || '').trim();
      return choiceCue.test(stem) || /[（(]\s*[)）]\s*$/.test(stem);
    });
  }
  source.questions = kept;
  source.warnings = uniqueStrings(source.warnings || []);
  if (dropped) {
    source.warnings.push('有 ' + dropped + ' 条只找到答案/解析，没有题干，已跳过；可开启 AI 辅助还原题目');
  }
  if (!kept.length && all.length) source.answerOnly = true;
  return source;
}

function parseQuestions(blocks, options) {
  const sections = splitSections(blocks);
  if (sections.length <= 1) return finalizeResult(parseQuestionsCore(blocks, options));
  for (const section of sections) section.type = classifySection(section);
  // 只有一个答案条目的同名小节，也按答案区处理。
  const seenQuestionKeys = new Set();
  for (const section of sections) {
    if (section.type === 'questions' && section.key) {
      seenQuestionKeys.add(section.key);
    } else if (section.type === 'other' && section.key && seenQuestionKeys.has(section.key)) {
      const stats = sectionStats(section.blocks);
      if (stats.answerEntries >= 1 && stats.options < 2) section.type = 'answers';
    }
  }
  const questionSections = sections.filter((s) => s.type === 'questions');
  const answerSections = sections.filter((s) => s.type === 'answers');
  const keys = new Set();
  let repeated = false;
  for (const section of sections) {
    if (!section.key) continue;
    if (keys.has(section.key)) repeated = true;
    else keys.add(section.key);
  }
  if (questionSections.length && (repeated || (questionSections.length === 1 && answerSections.length === 1))) {
    return finalizeResult(parseSectioned(sections, options));
  }
  return finalizeResult(parseQuestionsCore(blocks, options));
}

module.exports = { parseQuestions };
