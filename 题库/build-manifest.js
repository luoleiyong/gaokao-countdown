'use strict';
/*
 * 扫描 题库/<学科>/bank.json，校验并生成 manifest.json。
 * 用法：在 题库 目录执行 node build-manifest.js
 * 只写本地文件，不会上传 GitHub。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const REPO = 'luoleiyong/gaokao-countdown';
const BRANCH = 'master';
const SUBJECTS = [
  { folder: '语文', id: 'chinese' },
  { folder: '数学', id: 'math' },
  { folder: '英语', id: 'english' },
  { folder: '日语', id: 'japanese' },
  { folder: '物理', id: 'physics' },
  { folder: '化学', id: 'chemistry' },
  { folder: '生物', id: 'biology' },
  { folder: '政治', id: 'politics' },
  { folder: '历史', id: 'history' },
  { folder: '地理', id: 'geography' }
];

function text(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}
const IMAGE_RE = /^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*\.(png|jpe?g|webp|gif|bmp)$/i;
function imageRel(value) {
  const rel = String(value).replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!IMAGE_RE.test(rel) || rel.split('/').some((seg) => seg === '..')) return '';
  return rel;
}
function checkImage(item, tag, folder) {
  const list = [];
  if (item.imgs != null) {
    if (!Array.isArray(item.imgs)) throw new Error(tag + ' imgs 需为数组');
    if (item.imgs.length > 30) throw new Error(tag + ' imgs 最多 30 张');
    item.imgs.forEach((value) => {
      const rel = imageRel(value);
      if (!rel) throw new Error(tag + ' imgs 需为相对路径的 png / jpg / webp / gif / bmp');
      if (!list.includes(rel)) list.push(rel);
    });
  }
  if (item.img != null && item.img !== '') {
    const rel = imageRel(item.img);
    if (!rel) throw new Error(tag + ' img 需为相对路径的 png / jpg / webp / gif / bmp');
    if (!list.includes(rel)) list.unshift(rel);
  }
  list.forEach((rel) => {
    if (!fs.existsSync(path.join(ROOT, folder, ...rel.split('/')))) {
      throw new Error(tag + ' 缺少配图文件：' + folder + '/' + rel);
    }
  });
}
function checkOptionImages(item, tag, folder) {
  if (item.oimgs == null) return;
  if (!Array.isArray(item.oimgs) || item.oimgs.length !== 4) throw new Error(tag + ' oimgs 需为 4 组数组');
  let total = 0;
  item.oimgs.forEach((group, oi) => {
    if (!Array.isArray(group)) throw new Error(tag + ' oimgs 第 ' + (oi + 1) + ' 组需为数组');
    if (group.length > 4) throw new Error(tag + ' 选项 ' + 'ABCD'[oi] + ' 配图最多 4 张');
    total += group.length;
    group.forEach((value) => {
      const rel = imageRel(value);
      if (!rel) throw new Error(tag + ' oimgs 需为相对路径的 png / jpg / webp / gif / bmp');
      if (!fs.existsSync(path.join(ROOT, folder, ...rel.split('/')))) {
        throw new Error(tag + ' 缺少选项配图文件：' + folder + '/' + rel);
      }
    });
  });
  if (total > 16) throw new Error(tag + ' 选项配图合计最多 16 张');
}
function validateBank(raw, subject, label) {
  if (!raw || typeof raw !== 'object') throw new Error(label + ' 不是对象');
  if (Number(raw.schema) !== 1) throw new Error(label + ' schema 需为 1');
  if (String(raw.subject || '') !== subject) throw new Error(label + ' subject 需为 ' + subject);
  const judge = Array.isArray(raw.judge) ? raw.judge : [];
  const choice = Array.isArray(raw.choice) ? raw.choice : [];
  const jids = new Set();
  const cids = new Set();
  judge.forEach((item, i) => {
    const tag = label + ' 判断题第 ' + (i + 1) + ' 条';
    const id = text(item.id, 40);
    if (!new RegExp('^' + subject + '-j\\d{1,4}$').test(id)) throw new Error(tag + ' id 需为 ' + subject + '-j0001');
    if (jids.has(id)) throw new Error(tag + ' id 重复');
    jids.add(id);
    if (text(item.q, 300).length < 4) throw new Error(tag + ' q 过短');
    if (typeof item.a !== 'boolean') throw new Error(tag + ' a 需为 true/false');
    if (text(item.why, 500).length < 5) throw new Error(tag + ' why 过短');
    if (text(item.h, 300).length < 3) throw new Error(tag + ' h 过短');
    if (![1, 2, 3].includes(Number(item.lv))) throw new Error(tag + ' lv 需为 1/2/3');
    checkImage(item, tag, label);
  });
  choice.forEach((item, i) => {
    const tag = label + ' 选择题第 ' + (i + 1) + ' 条';
    const id = text(item.id, 40);
    if (!new RegExp('^' + subject + '-c\\d{1,4}$').test(id)) throw new Error(tag + ' id 需为 ' + subject + '-c0001');
    if (cids.has(id)) throw new Error(tag + ' id 重复');
    cids.add(id);
    if (text(item.q, 300).length < 4) throw new Error(tag + ' q 过短');
    const optionImages = Array.isArray(item.oimgs) ? item.oimgs : [];
    if (!Array.isArray(item.o) || item.o.length !== 4
      || item.o.some((x, oi) => !text(x, 200) && !(Array.isArray(optionImages[oi]) && optionImages[oi].length))) {
      throw new Error(tag + ' 需要 4 个选项（文字或选项图）');
    }
    if (!Number.isInteger(Number(item.a)) || Number(item.a) < 0 || Number(item.a) > 3) {
      throw new Error(tag + ' a 需为 0-3');
    }
    if (text(item.why, 500).length < 5) throw new Error(tag + ' why 过短');
    if (text(item.h, 300).length < 3) throw new Error(tag + ' h 过短');
    if (![1, 2, 3].includes(Number(item.lv))) throw new Error(tag + ' lv 需为 1/2/3');
    checkImage(item, tag, label);
    checkOptionImages(item, tag, label);
  });
  return {
    version: text(raw.version, 32) || '未标注',
    updatedAt: text(raw.updatedAt, 32),
    judge: judge.length,
    choice: choice.length
  };
}

const banks = [];
const errors = [];
SUBJECTS.forEach((s) => {
  const file = path.join(ROOT, s.folder, 'bank.json');
  if (!fs.existsSync(file)) return;
  try {
    const buf = fs.readFileSync(file);
    const raw = JSON.parse(buf.toString('utf8').replace(/^\uFEFF/, ''));
    const info = validateBank(raw, s.id, s.folder);
    const rel = encodeURI('题库/' + s.folder + '/bank.json');
    banks.push({
      subject: s.id,
      version: info.version,
      updatedAt: info.updatedAt,
      judge: info.judge,
      choice: info.choice,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      urls: [
        'https://cdn.jsdelivr.net/gh/' + REPO + '@' + BRANCH + '/' + rel,
        'https://raw.githubusercontent.com/' + REPO + '/' + BRANCH + '/' + rel
      ]
    });
    console.log('[OK] ' + s.folder + '：判断 ' + info.judge + ' / 选择 ' + info.choice);
  } catch (e) {
    errors.push(s.folder + '：' + e.message);
    console.error('[ERR] ' + s.folder + '：' + e.message);
  }
});

if (errors.length) {
  console.error('\n共 ' + errors.length + ' 个科目校验失败，未生成 manifest.json。');
  process.exitCode = 1;
} else {
  const manifest = {
    schema: 1,
    updatedAt: new Date().toISOString().slice(0, 10),
    banks
  };
  fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log('\n已生成 manifest.json，共 ' + banks.length + ' 科。');
}
