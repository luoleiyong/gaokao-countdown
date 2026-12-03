'use strict';

// 与 题库/README.md、题库/build-manifest.js 保持一致的十科学科映射。
const LIST = [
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

const BY_ID = Object.fromEntries(LIST.map((s) => [s.id, s]));
const BY_FOLDER = Object.fromEntries(LIST.map((s) => [s.folder, s]));

const ALIASES = {
  chinese: ['语文', 'chinese', 'chn'],
  math: ['数学', 'math', 'mathematics'],
  english: ['英语', 'english', 'eng'],
  japanese: ['日语', 'japanese', 'jp'],
  physics: ['物理', 'physics', 'phy'],
  chemistry: ['化学', 'chemistry', 'chem'],
  biology: ['生物', 'biology', 'bio'],
  politics: ['政治', 'politics', 'pol'],
  history: ['历史', 'history', 'his'],
  geography: ['地理', 'geography', 'geo']
};

function normalizeId(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase();
  if (BY_ID[raw]) return raw;
  if (BY_FOLDER[raw]) return BY_FOLDER[raw].id;
  for (const s of LIST) {
    if (ALIASES[s.id].some((a) => raw === a.toLowerCase())) return s.id;
  }
  return '';
}

function guessSubject(text) {
  const src = String(text == null ? '' : text);
  for (const s of LIST) {
    if (src.includes(s.folder)) return s.id;
    if (ALIASES[s.id].some((a) => a.length > 2 && src.toLowerCase().includes(a.toLowerCase()))) return s.id;
  }
  return '';
}

module.exports = { LIST, BY_ID, BY_FOLDER, normalizeId, guessSubject };
