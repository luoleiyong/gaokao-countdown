'use strict';

const fs = require('fs');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle
} = require('docx');
const { nativeImage } = require('electron');
const SUBJECTS = require('./subjects');

const FONT = 'Microsoft YaHei';
const INK = '1F1B16';
const DIM = '6B6257';
const RED = 'A83226';

function textParagraph(text, options) {
  const opts = options || {};
  return new Paragraph({
    spacing: { after: opts.after == null ? 90 : opts.after, line: 330 },
    indent: opts.indent,
    alignment: opts.align,
    children: [
      new TextRun({
        text: String(text == null ? '' : text),
        bold: Boolean(opts.bold),
        color: opts.color || INK,
        size: opts.size || 21,
        font: FONT
      })
    ]
  });
}

function imageParagraph(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const image = nativeImage.createFromPath(file);
    if (image.isEmpty()) return null;
    const size = image.getSize();
    const maxWidth = 430;
    const width = Math.min(maxWidth, Math.max(120, size.width));
    const height = Math.max(60, Math.round((size.height / Math.max(1, size.width)) * width));
    return new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 140 },
      children: [
        new ImageRun({
          type: 'png',
          data: image.toPNG(),
          transformation: { width, height },
          altText: { name: '题目配图', description: '题库配图', title: '题目配图' }
        })
      ]
    });
  } catch (_) {
    return null;
  }
}

function answerLine(kind, item) {
  if (kind === 'judge') return item.a === true ? '答案：正确' : '答案：错误';
  const index = Number(item.a);
  return '答案：' + (['A', 'B', 'C', 'D'][index] || '未标注');
}

async function buildDocxBuffer(bank, dir, subjectId) {
  const subject = SUBJECTS.BY_ID[subjectId] || { folder: subjectId, label: subjectId };
  const root = path.join(dir, subject.folder);
  const judge = Array.isArray(bank.judge) ? bank.judge : [];
  const choice = Array.isArray(bank.choice) ? bank.choice : [];
  const children = [];

  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 60 },
    children: [new TextRun({ text: '「' + subject.label + '」题库核对稿', bold: true, size: 40, font: FONT, color: INK })]
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 260 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'C9BFAE', space: 8 } },
    children: [new TextRun({
      text: '版本 ' + (bank.version || '未标注') + ' · 更新于 ' + (bank.updatedAt || '未标注') +
        ' · 判断 ' + judge.length + ' 题 / 选择 ' + choice.length + ' 题',
      size: 18,
      color: DIM,
      font: FONT
    })]
  }));

  const pushSection = (title, items, kind) => {
    if (!items.length) return;
    children.push(new Paragraph({
      spacing: { before: 200, after: 140 },
      children: [new TextRun({ text: title, bold: true, size: 28, color: INK, font: FONT })]
    }));
    items.forEach((item, index) => {
      children.push(textParagraph((index + 1) + '. ' + String(item.q || ''), { bold: true, after: 80 }));
      if (kind === 'choice' && Array.isArray(item.o)) {
        item.o.forEach((option, i) => {
          const isRight = Number(item.a) === i;
          children.push(textParagraph(['A', 'B', 'C', 'D'][i] + '．' + option, {
            indent: { left: 360 },
            color: isRight ? RED : INK,
            bold: isRight,
            after: 40
          }));
        });
      }
      children.push(textParagraph(answerLine(kind, item), { color: RED, bold: true, after: 40 }));
      if (item.img) {
        const img = imageParagraph(path.join(root, ...String(item.img).replace(/\\/g, '/').split('/')));
        if (img) children.push(img);
      }
      if (item.why) children.push(textParagraph('解析：' + item.why, { color: DIM, after: 40 }));
      if (item.h) children.push(textParagraph('知识点提示：' + item.h, { color: DIM, after: 120 }));
    });
  };

  pushSection('一、判断题', judge, 'judge');
  pushSection('二、选择题', choice, 'choice');

  if (!judge.length && !choice.length) {
    children.push(textParagraph('该学科题库还是空的。', { color: DIM }));
  }

  const doc = new Document({
    creator: '题库工坊',
    title: subject.label + '题库核对稿',
    description: '由题库工坊导出，用于人工核对',
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 21, color: INK }
        }
      }
    },
    sections: [{
      properties: {
        page: {
          margin: { top: 1000, right: 1000, bottom: 1000, left: 1000 }
        }
      },
      children
    }]
  });
  return Packer.toBuffer(doc);
}

module.exports = { buildDocxBuffer };
