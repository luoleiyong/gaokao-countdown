'use strict';

const fs = require('fs');
const path = require('path');
const SUBJECTS = require('./subjects');
const { clampText, normalizedQuestion } = require('./validate');

const MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp'
};

function stripBom(text) {
  return String(text || '').replace(/^\uFEFF/, '');
}

function bankFile(dir, subjectId) {
  const subject = SUBJECTS.BY_ID[subjectId];
  if (!subject) throw new Error('未知学科：' + subjectId);
  return path.join(dir, subject.folder, 'bank.json');
}

function readBankFile(file) {
  const raw = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
  return raw;
}

function readBank(dir, subjectId) {
  const file = bankFile(dir, subjectId);
  if (!fs.existsSync(file)) return { exists: false, path: file, bank: null };
  return { exists: true, path: file, bank: readBankFile(file) };
}

function scanBankDir(dir) {
  const root = String(dir || '').trim();
  const subjects = SUBJECTS.LIST.map((subject) => {
    const file = path.join(root, subject.folder, 'bank.json');
    const row = {
      ...subject,
      file,
      hasFolder: fs.existsSync(path.join(root, subject.folder)),
      hasBank: false,
      judge: 0,
      choice: 0,
      version: '',
      updatedAt: '',
      error: ''
    };
    if (fs.existsSync(file)) {
      try {
        const bank = readBankFile(file);
        row.hasBank = true;
        row.judge = Array.isArray(bank.judge) ? bank.judge.length : 0;
        row.choice = Array.isArray(bank.choice) ? bank.choice.length : 0;
        row.version = clampText(bank.version, 32);
        row.updatedAt = clampText(bank.updatedAt, 32);
      } catch (e) {
        row.error = e.message;
      }
    }
    return row;
  });
  const hasManifest = fs.existsSync(path.join(root, 'manifest.json'));
  return {
    dir: root,
    ok: Boolean(root) && (hasManifest || subjects.some((s) => s.hasFolder)),
    hasManifest,
    subjects
  };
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

function pad4(n) {
  return String(n).padStart(4, '0');
}

function nextVersion(existingVersion, today) {
  const day = today || new Date().toISOString().slice(0, 10);
  const old = clampText(existingVersion, 32);
  if (!old) return day;
  if (old === day) return day + '.2';
  if (old.startsWith(day + '.')) {
    const n = Number(old.slice(day.length + 1));
    return day + '.' + (Number.isFinite(n) && n >= 2 ? n + 1 : 2);
  }
  return day;
}

// 把编辑器里的题目转成 bank.json 条目；id 从已有题库的最大编号继续。
function buildBank(options) {
  const opts = options || {};
  const subjectId = SUBJECTS.normalizeId(opts.subject);
  const subject = SUBJECTS.BY_ID[subjectId];
  if (!subject) throw new Error('请选择学科');
  const mergeMode = opts.mergeMode === 'replace' ? 'replace' : 'append';
  const existing = opts.existing && typeof opts.existing === 'object' ? opts.existing : null;
  const oldJudge = mergeMode === 'append' && existing && Array.isArray(existing.judge) ? existing.judge : [];
  const oldChoice = mergeMode === 'append' && existing && Array.isArray(existing.choice) ? existing.choice : [];
  const judge = oldJudge.map((item) => ({ ...item }));
  const choice = oldChoice.map((item) => ({ ...item }));

  let nextJudge = maxSuffix(judge, subjectId, 'j') + 1;
  let nextChoice = maxSuffix(choice, subjectId, 'c') + 1;

  const seen = new Set();
  for (const item of [...judge, ...choice]) {
    const key = normalizedQuestion(item && item.q);
    if (key) seen.add(key);
  }

  const skipped = [];
  const items = [];

  for (const question of Array.isArray(opts.questions) ? opts.questions : []) {
    const uid = question && question.uid ? question.uid : '';
    const kind = question && question.kind;
    if (kind !== 'judge' && kind !== 'choice') {
      skipped.push({ uid, reason: '无法判断题型，已跳过' });
      continue;
    }
    const q = clampText(question.q, 300);
    if (!q) {
      skipped.push({ uid, reason: '题干为空，已跳过' });
      continue;
    }
    const key = normalizedQuestion(q);
    if (key && seen.has(key)) {
      skipped.push({ uid, reason: '题干与已有题目重复，已跳过' });
      continue;
    }
    if (key) seen.add(key);

    const base = {
      q,
      why: clampText(question.why, 500) || '（解析待补充）',
      h: clampText(question.hint, 300) || '（知识点提示待补充）',
      lv: [1, 2, 3].includes(Number(question.level)) ? Number(question.level) : 2
    };
    const images = Array.isArray(question.images) ? question.images.filter((img) => img && img.dataUrl) : [];
    if (images.length) base._images = images.slice(0, 30);
    base._uid = uid;

    if (kind === 'judge') {
      const item = {
        id: subjectId + '-j' + pad4(nextJudge++),
        ...base,
        a: question.answer === true
      };
      judge.push(item);
      items.push(item);
    } else {
      const options = Array.isArray(question.options) ? question.options.slice(0, 4) : [];
      while (options.length < 4) options.push('');
      const item = {
        id: subjectId + '-c' + pad4(nextChoice++),
        ...base,
        o: options.map((x) => clampText(x, 200)),
        a: Number.isInteger(Number(question.answer)) ? Number(question.answer) : 0
      };
      choice.push(item);
      items.push(item);
    }
  }

  const version = nextVersion(existing && existing.version, opts.today);
  const bank = {
    schema: 1,
    subject: subjectId,
    version,
    updatedAt: clampText(opts.today || new Date().toISOString().slice(0, 10), 32),
    judge,
    choice
  };
  return { bank, items, skipped, subject };
}

function cleanItem(item) {
  const out = {};
  for (const key of Object.keys(item || {})) {
    if (key === '_uid' || key === '_images' || key === 'imgData' || key === 'uid' || key === 'kind') continue;
    out[key] = item[key];
  }
  return out;
}

function publicBank(bank) {
  return {
    schema: bank.schema,
    subject: bank.subject,
    version: bank.version,
    updatedAt: bank.updatedAt,
    judge: (bank.judge || []).map(cleanItem),
    choice: (bank.choice || []).map(cleanItem)
  };
}

function decodeDataUrl(dataUrl) {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ''));
  if (!m) throw new Error('配图数据无效');
  const mime = (m[1] || 'image/png').toLowerCase();
  const ext = MIME_EXT[mime];
  if (!ext) throw new Error('配图格式不支持：' + mime + '，请用 png / jpg / webp / gif / bmp');
  const buffer = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
  return { mime, ext, buffer };
}

// 把题目里的 dataUrl 配图写到 <题库>/<学科>/images/，写入 imgs 数组，img 保留第一张兼容旧主程序。
function writeImages(dir, subjectId, items) {
  const subject = SUBJECTS.BY_ID[subjectId];
  if (!subject) throw new Error('未知学科：' + subjectId);
  const imageDir = path.join(dir, subject.folder, 'images');
  const written = [];
  // 先整体检查，避免写到一半才发现某张图过大或数量超限。
  const prepared = [];
  for (const item of Array.isArray(items) ? items : []) {
    const images = Array.isArray(item._images) ? item._images : [];
    if (!images.length) continue;
    if (images.length > 30) throw new Error(item.id + ' 的配图超过 30 张');
    const list = [];
    images.forEach((image, index) => {
      const decoded = decodeDataUrl(image.dataUrl);
      if (decoded.buffer.length > 3 * 1024 * 1024) {
        throw new Error(item.id + ' 的第 ' + (index + 1) + ' 张配图超过 3 MB');
      }
      list.push(decoded);
    });
    prepared.push({ item, list });
  }
  for (const entry of prepared) {
    const { item, list } = entry;
    fs.mkdirSync(imageDir, { recursive: true });
    item.imgs = list.map((decoded, index) => {
      const fileName = item.id + '-' + String(index + 1).padStart(2, '0') + decoded.ext;
      const target = path.join(imageDir, fileName);
      fs.writeFileSync(target, decoded.buffer);
      written.push({ id: item.id, path: target, bytes: decoded.buffer.length });
      return 'images/' + fileName;
    });
    item.img = item.imgs[0];
  }
  for (const item of Array.isArray(items) ? items : []) {
    delete item._images;
    delete item._uid;
  }
  return written;
}

function writeBankFile(dir, subjectId, bank) {
  const file = bankFile(dir, subjectId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(publicBank(bank), null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
  return file;
}

module.exports = {
  bankFile,
  readBank,
  readBankFile,
  scanBankDir,
  buildBank,
  publicBank,
  writeImages,
  writeBankFile,
  decodeDataUrl,
  nextVersion
};
