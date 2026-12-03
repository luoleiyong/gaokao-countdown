'use strict';

// 题库工坊解析引擎自测。
// 运行：node test/parse-test.js
// 说明：样例 docx 用本机 python-docx 在系统临时目录生成，测试结束会删除；
//       不读写用户真实题库，也不往 题库/ 目录写任何文件。

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { parseDocx } = require('../lib/parse-docx');
const { parsePdf } = require('../lib/parse-pdf');
const { parseText } = require('../lib/parse-text');
const { parseQuestions } = require('../lib/parse-questions');

let failed = 0;
function assert(ok, message) {
  if (ok) {
    console.log('  ok   ' + message);
  } else {
    failed += 1;
    console.error('  FAIL ' + message);
  }
}

function equal(actual, expected, message) {
  assert(actual === expected, message + '（实际 ' + JSON.stringify(actual) + '，期望 ' + JSON.stringify(expected) + '）');
}

// 1x1 PNG，用于 docx 配图
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const PY_SOURCE = `# -*- coding: utf-8 -*-
import sys, base64
from io import BytesIO
from docx import Document

out = sys.argv[1]
doc = Document()

def p(text=''):
    doc.add_paragraph(text)

p('一、判断题（每题 2 分）')
p('1. 地球是太阳系中唯一有生命的行星。（√）')
p('考点：天体系统')
p('难度：基础')
p('2. 声音在真空中传播速度最快。（×）')
p('3. 水的化学式是 H2O。（√）')
p('4. 铁在潮湿空气中容易生锈。（√）')
p('5. 电流的单位是伏特。（×）')

p('二、选择题（每题 3 分）')
p('6. 下列属于可再生能源的是（ ）')
p('A．煤炭')
p('B．石油')
p('C．风能')
p('D．天然气')
p('考点：能源分类')
p('难度：中等')

p('7. 下列数值中最接近 2.5 的是（ ）')
p('A．2  B．2.4  C．3  D．1')

p('8. 如图所示，函数图像经过原点，则下列说法正确的是（ ）')
doc.add_picture(BytesIO(base64.b64decode('${PNG_BASE64}')))
p('A．图像开口向上')
p('B．图像开口向下')
p('C．图像与 x 轴无交点')
p('D．无法判断')
p('难度：★★')

p('9. 下列哪一项是哺乳动物（ ）')
p('A．鲨鱼')
p('B．鲸')
p('C．鳄鱼')
p('D．青蛙')

p('10. 光在真空中的传播速度约为（ ）')
p('A．3×10⁸ m/s')
p('B．3×10⁵ m/s')
p('C．3×10⁶ m/s')
p('D．3×10⁴ m/s')

p('参考答案与解析')
p('1.√ 2.× 3.√ 4.√ 5.×')
p('6.C 7.B 8.A 9.B 10.A')
p('1.【解析】地球是已知唯一存在生命的行星。')
p('2.【解析】真空不能传声，声音在真空中无法传播。')
p('3.【解析】水由氢、氧两种元素组成。')
p('4.【解析】铁生锈需要同时接触水和氧气。')
p('5.【解析】电流的单位是安培，伏特是电压单位。')
p('6.【解析】风能可以持续再生，煤炭、石油、天然气属于化石能源。')
p('7.【解析】2.4 与 2.5 的差值最小。')
p('8.【解析】由图像可知抛物线开口向上。')
p('9.【解析】鲸是哺乳动物，其余为鱼类、爬行类或两栖类。')
p('10.【解析】光速约为 3×10⁸ m/s。')

doc.save(out)
print('ok')
`;

async function testDocx(tmpDir) {
  console.log('\n[1] docx：判断题 5 + 选择题 5 + 卷尾答案解析 + 配图');
  const pyPath = path.join(tmpDir, 'make-sample.py');
  const docxPath = path.join(tmpDir, 'sample-questions.docx');
  fs.writeFileSync(pyPath, PY_SOURCE, 'utf8');

  const py = spawnSync('python', [pyPath, docxPath], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  });
  if (py.status !== 0 || !fs.existsSync(docxPath)) {
    assert(false, '用 python-docx 生成样例 docx 失败：' + (py.stderr || py.stdout || '').split('\n')[0]);
    return;
  }
  assert(true, '样例 docx 已生成（' + fs.statSync(docxPath).size + ' 字节）');

  const parsedDocx = await parseDocx(fs.readFileSync(docxPath));
  assert(parsedDocx.blocks.length > 0, 'parseDocx 产出 block 数：' + parsedDocx.blocks.length);
  const imageBlocks = parsedDocx.blocks.filter((b) => b.images && b.images.length);
  assert(imageBlocks.length === 1, 'parseDocx 识别到 1 个图片段落（实际 ' + imageBlocks.length + '）');

  const result = parseQuestions(parsedDocx.blocks, { mode: 'auto', defaultType: 'auto', defaultLevel: 2 });
  const questions = result.questions;
  const judge = questions.filter((q) => q.kind === 'judge');
  const choice = questions.filter((q) => q.kind === 'choice');
  equal(questions.length, 10, '题目总数');
  equal(judge.length, 5, '判断题数量');
  equal(choice.length, 5, '选择题数量');
  equal(result.answerSection.found, true, '识别到卷尾答案区');
  equal(result.answerSection.count, 10, '卷尾答案条目数');

  const expected = [true, false, true, true, false, 2, 1, 0, 1, 0];
  for (let i = 0; i < expected.length; i += 1) {
    equal(questions[i] && questions[i].answer, expected[i], '第 ' + (i + 1) + ' 题答案');
  }

  const missingWhy = questions.filter((q) => String(q.why || '').trim().length < 5);
  equal(missingWhy.length, 0, '全部题目都有解析（缺失 ' + missingWhy.length + ' 条）');
  equal(questions[0].level, 1, '第 1 题难度（基础）');
  equal(questions[5].level, 2, '第 6 题难度（中等）');
  assert(/天体系统/.test(questions[0].hint), '第 1 题考点挂载：' + questions[0].hint);
  assert(/能源分类/.test(questions[5].hint), '第 6 题考点挂载：' + questions[5].hint);
  equal(questions[7].images.length, 1, '第 8 题配图数量');
  assert(questions[7].images.length === 1 && /^data:image\/png;base64,/.test(questions[7].images[0].dataUrl),
    '第 8 题配图为 PNG dataUrl');

  console.log('  样例答案：' + questions.map((q) => q.answerRaw || '-').join(' '));
  console.log('  题型：' + questions.map((q) => q.kind === 'judge' ? '判' : (q.kind === 'choice' ? '选' : '?')).join(''));
  if (result.warnings.length) console.log('  解析告警：' + result.warnings.join(' / '));
}

function choiceText(questionCount, tailLine) {
  const lines = [];
  for (let i = 1; i <= questionCount; i += 1) {
    lines.push(i + '. 选择题' + i + '（ ）');
    lines.push('A．甲');
    lines.push('B．乙');
    lines.push('C．丙');
    lines.push('D．丁');
  }
  lines.push('参考答案');
  lines.push(tailLine);
  return lines.join('\n');
}

function testTextTail() {
  console.log('\n[2] 纯文本卷尾答案：1-5 ABCDA 与 1.A 2.B');

  const first = parseText(choiceText(2, '1-5 ABCDA'));
  const r1 = parseQuestions(first.blocks, { mode: 'tail' });
  equal(r1.questions.length, 2, '文本题目数量');
  equal(r1.questions[0].answer, 0, '「1-5 ABCDA」第 1 题答案 A');
  equal(r1.questions[1].answer, 1, '「1-5 ABCDA」第 2 题答案 B');
  equal(r1.answerSection.count, 5, '「1-5 ABCDA」答案条目数');

  const second = parseText(choiceText(2, '1.A 2.B'));
  const r2 = parseQuestions(second.blocks, { mode: 'tail' });
  equal(r2.questions.length, 2, '「1.A 2.B」题目数量');
  equal(r2.questions[0].answer, 0, '「1.A 2.B」第 1 题答案 A');
  equal(r2.questions[1].answer, 1, '「1.A 2.B」第 2 题答案 B');
  equal(r2.answerSection.found, true, '「1.A 2.B」识别到答案区');
}

// ---------- 最小 PDF（Helvetica + ASCII） ----------
function escapePdfText(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function pdfContentStream(lines) {
  let out = 'BT\n/F1 14 Tf\n72 740 Td\n';
  lines.forEach((line, index) => {
    if (index > 0) out += '0 -24 Td\n';
    out += '(' + escapePdfText(line) + ') Tj\n';
  });
  out += 'ET\n';
  return out;
}

function buildPdf(pagesLines) {
  const n = pagesLines.length;
  const pageStart = 3;
  const contentStart = 3 + n;
  const fontId = 3 + 2 * n;
  const objects = {};
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  for (let i = 0; i < n; i += 1) kids.push((pageStart + i) + ' 0 R');
  objects[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>';
  for (let i = 0; i < n; i += 1) {
    objects[pageStart + i] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] '
      + '/Resources << /Font << /F1 ' + fontId + ' 0 R >> >> '
      + '/Contents ' + (contentStart + i) + ' 0 R >>';
    const cs = pdfContentStream(pagesLines[i]);
    objects[contentStart + i] = '<< /Length ' + Buffer.byteLength(cs, 'ascii') + ' >>\nstream\n' + cs + 'endstream';
  }
  objects[fontId] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  let out = '%PDF-1.4\n';
  const offsets = [];
  for (let i = 1; i <= fontId; i += 1) {
    offsets[i] = Buffer.byteLength(out, 'ascii');
    out += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const xref = Buffer.byteLength(out, 'ascii');
  out += 'xref\n0 ' + (fontId + 1) + '\n0000000000 65535 f \n';
  for (let i = 1; i <= fontId; i += 1) {
    out += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  out += 'trailer\n<< /Size ' + (fontId + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Buffer.from(out, 'ascii');
}

async function testPdf() {
  console.log('\n[3] PDF：文本行与页数（ASCII 题号，中文需另用 Word/OCR）');
  const buffer = buildPdf([
    ['1. Which color is the sky?', 'A. Red', 'B. Blue', 'C. Green', 'D. Black'],
    ['2. Which number is even?', 'A. 3', 'B. 5', 'C. 8', 'D. 7']
  ]);
  const parsed = await parsePdf(buffer);
  equal(parsed.pages, 2, 'PDF 页数');
  const texts = parsed.blocks.map((b) => b.text);
  assert(texts.includes('1. Which color is the sky?'), 'PDF 提取到第 1 页题干行');
  assert(texts.includes('A. Red'), 'PDF 提取到选项行');

  const result = parseQuestions(parsed.blocks, { mode: 'auto' });
  equal(result.questions.length, 2, 'PDF 题目数量');
  equal(result.questions.filter((q) => q.kind === 'choice').length, 2, 'PDF 选择题数量');
  equal(result.questions[0].options.filter((o) => o).length, 4, 'PDF 第 1 题选项数量');
}

function testSectionedTail() {
  console.log('\n[4] 重复小节 + 文末答案：1．B。解析 / 7.答案 C / 10【答案】D');
  const text = [
    '微专题：有机化合物分子中原子共面、共线问题',
    '【真题演练】',
    '1．下列关于甲烷的说法正确的是( )',
    'A．甲烷是平面结构',
    'B．甲烷是正四面体结构',
    'C．甲烷所有原子共面',
    'D．甲烷不能发生取代反应',
    '2．乙烯分子中所有原子共平面( )',
    'A．正确',
    'B．错误',
    'C．无法判断',
    'D．以上都不对',
    '【题型突破•查漏缺】',
    '1．苯分子中所有原子共平面( )',
    'A．正确',
    'B．错误',
    'C．无法判断',
    'D．以上都不对',
    '【真题演练】',
    '1．B。解析：甲烷是正四面体结构，B 正确。',
    '2.答案 A',
    '解析：乙烯是平面结构，所有原子共平面。',
    '【题型突破•查漏缺】',
    '1【答案】A'
  ].join('\n');
  const result = parseQuestions(parseText(text).blocks, { mode: 'auto' });
  equal(result.questions.length, 3, '重复小节题目数量');
  equal(result.questions[0].answer, 1, '「1．B。解析」答案');
  equal(result.questions[1].answer, 0, '「2.答案 A」答案');
  equal(result.questions[2].answer, 0, '「1【答案】A」答案');
  assert(result.questions[0].why.includes('正四面体'), '「1．B。解析」解析挂载');
  assert(result.questions[1].why.includes('平面结构'), '下一段「解析」挂载');
  equal(result.answerSection.found, true, '识别到重复小节答案区');
  equal(result.answerSection.count, 3, '答案应用数量');
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-studio-parse-'));
  console.log('临时目录：' + tmpDir);
  try {
    await testDocx(tmpDir);
    testTextTail();
    await testPdf();
    testSectionedTail();
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      console.log('\n临时文件已删除：' + tmpDir);
    } catch (_) {
      console.warn('临时目录删除失败，请手动清理：' + tmpDir);
    }
  }

  console.log('\n结果：' + (failed ? (failed + ' 项失败') : '全部通过'));
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
