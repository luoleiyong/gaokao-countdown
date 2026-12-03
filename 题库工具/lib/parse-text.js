'use strict';

// 纯文本 / Markdown 解析：按行拆成 block，保留空行作为分节占位。
// 返回 { blocks, warnings }，block 结构与 parse-docx / parse-pdf 保持一致。

function parseText(text) {
  const warnings = [];
  const src = String(text == null ? '' : text).replace(/^\uFEFF/, '');
  const rawLines = src.split(/\r\n|\r|\n/);
  const blocks = [];
  let blankRun = 0;

  for (const rawLine of rawLines) {
    const line = String(rawLine == null ? '' : rawLine);
    if (!line.trim()) {
      blankRun += 1;
      // 连续空行最多保留一个，避免把整页空行都塞进分节判断
      if (blankRun === 1) {
        blocks.push({ text: '', images: [], page: 1, source: 'text' });
      }
      continue;
    }
    blankRun = 0;
    blocks.push({ text: line, images: [], page: 1, source: 'text' });
  }

  // 去掉末尾多余的空 block，中间空行保留
  while (blocks.length && !blocks[blocks.length - 1].text.trim()) {
    blocks.pop();
  }

  if (!blocks.length) {
    warnings.push('文本没有可解析的内容');
  }
  return { blocks, warnings };
}

module.exports = { parseText };
