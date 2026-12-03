'use strict';

const fs = require('fs');
const path = require('path');
const SUBJECTS = require('./subjects');

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp'
};

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function richText(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br>');
}

function imageTag(file) {
  try {
    if (!fs.existsSync(file)) return '';
    const ext = path.extname(file).toLowerCase();
    const mime = MIME[ext];
    if (!mime) return '';
    const stat = fs.statSync(file);
    if (stat.size > 6 * 1024 * 1024) return '';
    return '<img class="q-img" src="data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64') + '" alt="题目配图">';
  } catch (_) {
    return '';
  }
}

function buildPrintHtml(bank, dir, subjectId) {
  const subject = SUBJECTS.BY_ID[subjectId] || { folder: subjectId, label: subjectId };
  const root = path.join(dir, subject.folder);
  const judge = Array.isArray(bank.judge) ? bank.judge : [];
  const choice = Array.isArray(bank.choice) ? bank.choice : [];
  const date = bank.updatedAt || new Date().toISOString().slice(0, 10);

  const section = (title, items, kind) => {
    if (!items.length) return '';
    return '<section><h2>' + escapeHtml(title) + '</h2>' + items.map((item, index) => {
      const options = kind === 'choice' && Array.isArray(item.o)
        ? '<ol class="opts">' + item.o.map((option, i) => {
          const right = Number(item.a) === i;
          return '<li class="' + (right ? 'right' : '') + '"><b>' + ['A', 'B', 'C', 'D'][i] + '．</b>' + richText(option) + '</li>';
        }).join('') + '</ol>'
        : '';
      const answer = kind === 'judge'
        ? (item.a === true ? '正确' : '错误')
        : (['A', 'B', 'C', 'D'][Number(item.a)] || '未标注');
      return '<article class="q">' +
        '<div class="stem"><span class="no">' + (index + 1) + '.</span>' + richText(item.q) + '</div>' +
        options +
        (item.img ? imageTag(path.join(root, ...String(item.img).replace(/\\/g, '/').split('/'))) : '') +
        '<div class="answer">答案：' + escapeHtml(answer) + '</div>' +
        (item.why ? '<div class="why">解析：' + richText(item.why) + '</div>' : '') +
        (item.h ? '<div class="why">知识点提示：' + richText(item.h) + '</div>' : '') +
        '</article>';
    }).join('') + '</section>';
  };

  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>' +
    escapeHtml(subject.label) + '题库核对稿</title><style>' +
    '@page{size:A4;margin:16mm 15mm;}' +
    'body{margin:0;color:#1f1b16;font-family:"Microsoft YaHei","PingFang SC",sans-serif;font-size:10.5pt;line-height:1.65;}' +
    'h1{text-align:center;font-family:"Songti SC","SimSun",serif;font-size:22pt;letter-spacing:2px;margin:0 0 6px;}' +
    '.meta{text-align:center;color:#6b6257;font-size:9pt;border-bottom:1px solid #c9bfae;padding-bottom:10px;margin-bottom:16px;}' +
    'h2{font-family:"Songti SC","SimSun",serif;font-size:14pt;margin:18px 0 10px;padding-left:8px;border-left:4px solid #a83226;}' +
    '.q{margin:0 0 13px;break-inside:avoid;}' +
    '.stem{font-weight:600;}' +
    '.no{display:inline-block;min-width:18px;color:#a83226;}' +
    '.opts{list-style:none;margin:5px 0 0;padding:0 0 0 22px;}' +
    '.opts li{margin:2px 0;}' +
    '.opts li.right{color:#a83226;font-weight:600;}' +
    '.q-img{display:block;max-width:78%;max-height:70mm;margin:7px auto;}' +
    '.answer{color:#a83226;font-weight:600;margin-top:4px;}' +
    '.why{color:#6b6257;font-size:9.5pt;margin-top:2px;}' +
    'footer{position:fixed;bottom:0;left:0;right:0;text-align:center;color:#9b9285;font-size:8pt;}' +
    '</style></head><body><h1>「' + escapeHtml(subject.label) + '」题库核对稿</h1>' +
    '<div class="meta">版本 ' + escapeHtml(bank.version || '未标注') + ' · 更新于 ' + escapeHtml(date) +
    ' · 判断 ' + judge.length + ' 题 / 选择 ' + choice.length + ' 题</div>' +
    section('一、判断题', judge, 'judge') +
    section('二、选择题', choice, 'choice') +
    '<footer>由题库工坊生成 · 仅用于人工核对</footer></body></html>';
}

module.exports = { buildPrintHtml };
