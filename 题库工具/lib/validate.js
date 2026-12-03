'use strict';

const fs = require('fs');
const path = require('path');
const SUBJECTS = require('./subjects');

const IMAGE_RE = /^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*\.(png|jpe?g|webp|gif|bmp)$/i;
const MAX_IMAGES = 30;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const LEVELS = [1, 2, 3];

function clampText(value, max) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
}

function isPlaceholderText(value) {
  return /^（解析待补充|^（知识点提示待补充/.test(String(value == null ? '' : value).trim());
}

function normalizedQuestion(value) {
  return String(value == null ? '' : value)
    .replace(/[\s\u3000]+/g, '')
    .replace(/[，。？?！!、；;：:（）()【】\[\]「」『』]/g, '');
}

function checkImageRel(rel, tag, rootDir, folder) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!IMAGE_RE.test(clean) || clean.split('/').some((seg) => seg === '..')) {
    return { message: tag + ' img 需为相对路径的 png / jpg / webp / gif / bmp' };
  }
  if (rootDir) {
    const file = path.join(rootDir, folder, ...clean.split('/'));
    if (!fs.existsSync(file)) return { message: tag + ' 缺少配图文件：' + folder + '/' + clean };
    try {
      if (fs.statSync(file).size > MAX_IMAGE_BYTES) {
        return { message: tag + ' 配图 ' + clean + ' 超过 3 MB' };
      }
    } catch (_) {
      return { message: tag + ' 缺少配图文件：' + folder + '/' + clean };
    }
  }
  return null;
}

function checkImagePath(item, tag, rootDir, folder) {
  if (item.img == null || item.img === '') return null;
  return checkImageRel(item.img, tag, rootDir, folder);
}

// 校验 imgs 数组：逐项路径、文件存在、数量不超过 30、单张不超过 3 MB；img 单字段仍兼容。
function checkImageList(item, tag, rootDir, folder) {
  if (!Array.isArray(item.imgs)) return null;
  if (item.imgs.length > MAX_IMAGES) {
    return { message: tag + ' 配图最多 30 张，当前 ' + item.imgs.length + ' 张' };
  }
  const baseImg = String(item.img == null ? '' : item.img).replace(/\\/g, '/').replace(/^\.\//, '').trim();
  for (const rel of item.imgs) {
    if (typeof rel !== 'string' || !rel.trim()) {
      return { message: tag + ' imgs 里有空路径' };
    }
    const clean = rel.replace(/\\/g, '/').replace(/^\.\//, '').trim();
    if (clean === baseImg) continue;
    const err = checkImageRel(clean, tag, rootDir, folder);
    if (err) return err;
  }
  return null;
}

// 与 题库/build-manifest.js 的校验规则一致；rootDir 传入时额外检查配图是否存在。
function validateBank(raw, subjectId, options) {
  const opts = options || {};
  const subject = SUBJECTS.BY_ID[subjectId];
  const errors = [];
  const warnings = [];
  if (!subject) {
    return { valid: false, errors: [{ field: 'subject', message: '未知学科：' + subjectId }], warnings, stats: {} };
  }
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: [{ field: 'bank', message: '题库不是对象' }], warnings, stats: {} };
  }
  if (Number(raw.schema) !== 1) errors.push({ field: 'schema', message: 'schema 需为 1' });
  if (String(raw.subject || '') !== subjectId) errors.push({ field: 'subject', message: 'subject 需为 ' + subjectId });

  const judge = Array.isArray(raw.judge) ? raw.judge : [];
  const choice = Array.isArray(raw.choice) ? raw.choice : [];
  const jids = new Set();
  const cids = new Set();
  const qKeys = new Map();

  judge.forEach((item, i) => {
    const tag = '判断题第 ' + (i + 1) + ' 条';
    const uid = item && item._uid;
    const id = clampText(item && item.id, 40);
    if (!new RegExp('^' + subjectId + '-j\\d{1,4}$').test(id)) {
      errors.push({ uid, field: 'id', message: tag + ' id 需为 ' + subjectId + '-j0001' });
    } else if (jids.has(id)) {
      errors.push({ uid, field: 'id', message: tag + ' id 重复：' + id });
    } else {
      jids.add(id);
    }
    const q = clampText(item && item.q, 300);
    if (q.length < 4) errors.push({ uid, field: 'q', message: tag + ' 题干至少 4 个字' });
    const key = normalizedQuestion(q);
    if (key) {
      if (qKeys.has(key)) warnings.push({ uid, message: tag + ' 与第 ' + qKeys.get(key) + ' 条题干重复' });
      else qKeys.set(key, i + 1);
    }
    if (typeof (item && item.a) !== 'boolean') errors.push({ uid, field: 'a', message: tag + ' 答案需为 true / false' });
    if (clampText(item && item.why, 500).length < 5) errors.push({ uid, field: 'why', message: tag + ' 解析至少 5 个字' });
    else if (isPlaceholderText(item && item.why)) errors.push({ uid, field: 'why', message: tag + ' 解析还是占位文案，请改成真实解析' });
    if (clampText(item && item.h, 300).length < 3) errors.push({ uid, field: 'h', message: tag + ' 知识点提示至少 3 个字' });
    else if (isPlaceholderText(item && item.h)) errors.push({ uid, field: 'h', message: tag + ' 知识点提示还是占位文案，请改成真实提示' });
    if (!LEVELS.includes(Number(item && item.lv))) errors.push({ uid, field: 'lv', message: tag + ' 难度需为 1 / 2 / 3' });
    if (opts.checkImages !== false) {
      const imageError = checkImagePath(item || {}, tag, opts.rootDir, subject.folder);
      if (imageError) errors.push({ uid, field: 'img', message: imageError.message });
      const listError = checkImageList(item || {}, tag, opts.rootDir, subject.folder);
      if (listError) errors.push({ uid, field: 'imgs', message: listError.message });
    }
  });

  choice.forEach((item, i) => {
    const tag = '选择题第 ' + (i + 1) + ' 条';
    const uid = item && item._uid;
    const id = clampText(item && item.id, 40);
    if (!new RegExp('^' + subjectId + '-c\\d{1,4}$').test(id)) {
      errors.push({ uid, field: 'id', message: tag + ' id 需为 ' + subjectId + '-c0001' });
    } else if (cids.has(id)) {
      errors.push({ uid, field: 'id', message: tag + ' id 重复：' + id });
    } else {
      cids.add(id);
    }
    const q = clampText(item && item.q, 300);
    if (q.length < 4) errors.push({ uid, field: 'q', message: tag + ' 题干至少 4 个字' });
    const key = normalizedQuestion(q);
    if (key) {
      if (qKeys.has(key)) warnings.push({ uid, message: tag + ' 与第 ' + qKeys.get(key) + ' 条题干重复' });
      else qKeys.set(key, i + 1);
    }
    const out = item && item.o;
    if (!Array.isArray(out) || out.length !== 4 || out.some((x) => !clampText(x, 200))) {
      errors.push({ uid, field: 'o', message: tag + ' 需要 4 个非空选项' });
    }
    if (!Number.isInteger(Number(item && item.a)) || Number(item && item.a) < 0 || Number(item && item.a) > 3) {
      errors.push({ uid, field: 'a', message: tag + ' 答案下标需为 0–3' });
    }
    if (clampText(item && item.why, 500).length < 5) errors.push({ uid, field: 'why', message: tag + ' 解析至少 5 个字' });
    else if (isPlaceholderText(item && item.why)) errors.push({ uid, field: 'why', message: tag + ' 解析还是占位文案，请改成真实解析' });
    if (clampText(item && item.h, 300).length < 3) errors.push({ uid, field: 'h', message: tag + ' 知识点提示至少 3 个字' });
    else if (isPlaceholderText(item && item.h)) errors.push({ uid, field: 'h', message: tag + ' 知识点提示还是占位文案，请改成真实提示' });
    if (!LEVELS.includes(Number(item && item.lv))) errors.push({ uid, field: 'lv', message: tag + ' 难度需为 1 / 2 / 3' });
    if (opts.checkImages !== false) {
      const imageError = checkImagePath(item || {}, tag, opts.rootDir, subject.folder);
      if (imageError) errors.push({ uid, field: 'img', message: imageError.message });
      const listError = checkImageList(item || {}, tag, opts.rootDir, subject.folder);
      if (listError) errors.push({ uid, field: 'imgs', message: listError.message });
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      judge: judge.length,
      choice: choice.length,
      total: judge.length + choice.length,
      version: clampText(raw.version, 32),
      updatedAt: clampText(raw.updatedAt, 32)
    }
  };
}

// 校验编辑器里的一条题目（尚未分配 id、图片仍以 dataUrl 保存）。
function validateQuestion(question, subjectId) {
  const errors = [];
  const q = question || {};
  if (!['judge', 'choice'].includes(q.kind)) {
    return [{ field: 'kind', message: '无法判断是判断题还是选择题' }];
  }
  if (clampText(q.q, 300).length < 4) errors.push({ field: 'q', message: '题干至少 4 个字' });
  if (q.kind === 'choice') {
    const options = Array.isArray(q.options) ? q.options : [];
    if (options.length !== 4 || options.some((x) => !clampText(x, 200))) {
      errors.push({ field: 'o', message: '需要 4 个非空选项' });
    }
    if (!Number.isInteger(Number(q.answer)) || Number(q.answer) < 0 || Number(q.answer) > 3) {
      errors.push({ field: 'a', message: '请选择正确选项 A–D' });
    }
  } else if (typeof q.answer !== 'boolean') {
    errors.push({ field: 'a', message: '请选择正确 / 错误' });
  }
  if (clampText(q.why, 500).length < 5) errors.push({ field: 'why', message: '解析至少 5 个字' });
  else if (isPlaceholderText(q.why)) errors.push({ field: 'why', message: '解析还是占位文案，请改成真实解析' });
  if (clampText(q.hint, 300).length < 3) errors.push({ field: 'h', message: '知识点提示至少 3 个字' });
  else if (isPlaceholderText(q.hint)) errors.push({ field: 'h', message: '知识点提示还是占位文案，请改成真实提示' });
  if (!LEVELS.includes(Number(q.level))) errors.push({ field: 'lv', message: '难度需为 1 / 2 / 3' });
  const images = Array.isArray(q.images) ? q.images : [];
  if (images.some((img) => Number(img.size) > MAX_IMAGE_BYTES)) {
    errors.push({ field: 'img', message: '单张配图不能超过 3 MB' });
  }
  if (images.length > MAX_IMAGES) errors.push({ field: 'img', message: '每条题目最多 30 张配图' });
  return errors;
}

module.exports = { IMAGE_RE, clampText, normalizedQuestion, validateBank, validateQuestion };
