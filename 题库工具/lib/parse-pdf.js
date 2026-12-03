'use strict';

// PDF 解析：用 pdfjs-dist（legacy build）按页提取文字行与内嵌图片。
// 返回 { blocks, warnings, pages }，block = { text, images, page, source }。
// 图片会尽量用自带的极简 PNG 编码器转成 dataUrl；图片失败只记 warning，不影响文字。

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pathToFileURL } = require('url');

// 开发时用 node_modules/pdfjs-dist；
// 打包后由 builder.json 的 extraResources 放到 resources/pdfjs-dist。
function pdfjsBaseDir() {
  const candidates = [];
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'pdfjs-dist'));
  try {
    candidates.push(path.dirname(require.resolve('pdfjs-dist/package.json')));
  } catch (_) {
    /* 打包环境没有 node_modules 时走 extraResources */
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'legacy', 'build', 'pdf.mjs'))) return dir;
  }
  return candidates[0] || '';
}

const LINE_TOLERANCE = 3;

function toUint8(data) {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return null;
}

// ---------- 极简 PNG 编码（RGBA 输入） ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride)
      .copy(raw, y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function imageToRgba(imgData) {
  const width = Number(imgData.width) || 0;
  const height = Number(imgData.height) || 0;
  if (!width || !height) return null;
  const data = toUint8(imgData.data);
  if (!data) return null;

  const pixels = width * height;
  if (data.length === pixels * 4) {
    return { width, height, rgba: data };
  }
  if (data.length === pixels * 3) {
    const rgba = new Uint8Array(pixels * 4);
    for (let i = 0, j = 0; i < pixels; i += 1) {
      rgba[j] = data[i * 3];
      rgba[j + 1] = data[i * 3 + 1];
      rgba[j + 2] = data[i * 3 + 2];
      rgba[j + 3] = 255;
      j += 4;
    }
    return { width, height, rgba };
  }
  if (data.length === pixels) {
    const rgba = new Uint8Array(pixels * 4);
    for (let i = 0, j = 0; i < pixels; i += 1) {
      const v = data[i];
      rgba[j] = v;
      rgba[j + 1] = v;
      rgba[j + 2] = v;
      rgba[j + 3] = 255;
      j += 4;
    }
    return { width, height, rgba };
  }
  // GRAYSCALE_1BPP：每行按字节对齐、逐位打包
  const rowBytes = Math.ceil(width / 8);
  if (data.length >= rowBytes * height) {
    const rgba = new Uint8Array(pixels * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const bit = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0;
        const o = (y * width + x) * 4;
        rgba[o] = v;
        rgba[o + 1] = v;
        rgba[o + 2] = v;
        rgba[o + 3] = 255;
      }
    }
    return { width, height, rgba };
  }
  return null;
}

// ---------- 文本行分组 ----------
function joinLineItems(items) {
  let text = '';
  let prev = null;
  for (const item of items) {
    const str = String(item.str == null ? '' : item.str);
    if (!str) continue;
    if (prev) {
      const gap = item.x - (prev.x + (prev.w || 0));
      const tail = text.slice(-1);
      const head = str.charAt(0);
      if (gap > 1 && /[A-Za-z0-9,.;:!?)]$/.test(tail) && /^[A-Za-z0-9(]/.test(head)) {
        text += ' ';
      }
    }
    text += str;
    prev = item;
  }
  return text.trim();
}

function groupLines(textItems) {
  const items = [];
  for (const item of textItems) {
    if (!item || typeof item.str !== 'string' || !item.str.length) continue;
    const tr = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    items.push({
      str: item.str,
      x: Number(tr[4]) || 0,
      y: Number(tr[5]) || 0,
      w: Number(item.width) || 0,
      h: Math.abs(Number(tr[3])) || Number(item.height) || 10
    });
  }
  items.sort((a, b) => (b.y - a.y) || (a.x - b.x));

  const lines = [];
  for (const item of items) {
    let line = lines[lines.length - 1];
    if (!line || Math.abs(line.y - item.y) > LINE_TOLERANCE) {
      line = { y: item.y, items: [] };
      lines.push(line);
    } else {
      line.y = (line.y * line.items.length + item.y) / (line.items.length + 1);
    }
    line.items.push(item);
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = joinLineItems(line.items);
  }
  return lines.filter((line) => line.text);
}

// ---------- 图片提取 ----------
function mulMatrix(m, n) {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5]
  ];
}

// 有些图片对象是异步注册的，get 会抛错，这里用回调 + 超时兜底，绝不挂死。
function getImageObject(page, objId) {
  if (!page || !page.objs) return Promise.resolve(null);
  try {
    return Promise.resolve(page.objs.get(objId));
  } catch (_) {
    /* 还没 resolved，走回调 */
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, 1500);
    const finish = (data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(data || null);
    };
    try {
      page.objs.get(objId, finish);
    } catch (_) {
      finish(null);
    }
  });
}

async function extractPageImages(page, pdfjs, pageNum, warnings) {
  const out = [];
  let opList;
  try {
    opList = await page.getOperatorList();
  } catch (e) {
    warnings.push('第 ' + pageNum + ' 页读取绘图指令失败，图片已跳过');
    return out;
  }
  const OPS = pdfjs.OPS;
  const fnArray = opList.fnArray || [];
  const argsArray = opList.argsArray || [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let index = 0;

  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i];
    const args = argsArray[i] || [];
    if (fn === OPS.save) {
      stack.push(ctm.slice());
      continue;
    }
    if (fn === OPS.restore) {
      if (stack.length) ctm = stack.pop();
      continue;
    }
    if (fn === OPS.transform && Array.isArray(args)) {
      ctm = mulMatrix(ctm, args);
      continue;
    }
    if (fn === OPS.paintFormXObjectBegin) {
      stack.push(ctm.slice());
      if (Array.isArray(args[0])) ctm = mulMatrix(ctm, args[0]);
      continue;
    }
    if (fn === OPS.paintFormXObjectEnd) {
      if (stack.length) ctm = stack.pop();
      continue;
    }

    let imgData = null;
    if (fn === OPS.paintImageXObject || (OPS.paintJpegXObject != null && fn === OPS.paintJpegXObject)) {
      imgData = await getImageObject(page, args[0]);
    } else if (fn === OPS.paintInlineImageXObject) {
      imgData = args[0];
    } else {
      continue;
    }
    if (!imgData) continue;
    if (imgData.bitmap) {
      warnings.push('第 ' + pageNum + ' 页有一张位图无法直接编码，已跳过');
      continue;
    }

    let encoded = null;
    try {
      const parsed = imageToRgba(imgData);
      if (parsed) encoded = encodePng(parsed.width, parsed.height, parsed.rgba);
    } catch (_) {
      encoded = null;
    }
    if (!encoded) {
      warnings.push('第 ' + pageNum + ' 页有一张内嵌图片格式不支持，已跳过');
      continue;
    }
    index += 1;
    out.push({
      image: {
        name: 'page' + pageNum + '-img' + index + '.png',
        mime: 'image/png',
        dataUrl: 'data:image/png;base64,' + encoded.toString('base64'),
        size: encoded.length
      },
      x: ctm[4],
      y: ctm[5]
    });
  }
  return out;
}

// 图片挂到「图片下方最近的文本行」；找不到就单独生成一个空文字 block。
function attachImagesToLines(lines, images, pageNum) {
  const extra = [];
  for (const item of images) {
    let best = null;
    let bestDiff = Infinity;
    for (const line of lines) {
      if (line.y <= item.y + 1) {
        const diff = item.y - line.y;
        if (diff < bestDiff) {
          bestDiff = diff;
          best = line;
        }
      }
    }
    if (best) {
      best.images.push(item.image);
    } else {
      extra.push({ text: '', images: [item.image], page: pageNum, source: 'pdf' });
    }
  }
  return extra;
}

async function parsePdf(buffer) {
  if (!buffer || !buffer.length) throw new Error('PDF 文件为空');

  const pkgDir = pdfjsBaseDir();
  let pdfjs;
  try {
    pdfjs = await import(pathToFileURL(path.join(pkgDir, 'legacy', 'build', 'pdf.mjs')).href);
  } catch (e) {
    throw new Error('加载 PDF 解析库失败：' + e.message);
  }

  const cMapUrl = path.join(pkgDir, 'cmaps') + path.sep;
  const standardFontDataUrl = path.join(pkgDir, 'standard_fonts') + path.sep;

  const data = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
    cMapUrl,
    standardFontDataUrl,
    verbosity: 0
  });

  const doc = await loadingTask.promise;
  const blocks = [];
  const warnings = [];
  let textItemCount = 0;
  const totalPages = doc.numPages;

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      let content = null;
      try {
        content = await page.getTextContent();
      } catch (_) {
        warnings.push('第 ' + pageNum + ' 页文字读取失败，已跳过');
      }
      const lines = content ? groupLines(content.items || []) : [];
      textItemCount += lines.length;
      for (const line of lines) line.images = [];

      let images = [];
      try {
        images = await extractPageImages(page, pdfjs, pageNum, warnings);
      } catch (_) {
        warnings.push('第 ' + pageNum + ' 页图片提取失败，已跳过');
      }
      const extra = attachImagesToLines(lines, images, pageNum);

      for (const line of lines) {
        blocks.push({
          text: line.text,
          images: line.images,
          page: pageNum,
          source: 'pdf'
        });
      }
      blocks.push(...extra);

      try {
        await page.cleanup();
      } catch (_) {
        /* 清理失败不影响结果 */
      }
    }
  } finally {
    try {
      await doc.destroy();
    } catch (_) {
      /* 关闭失败忽略 */
    }
  }

  if (!textItemCount) {
    warnings.push('PDF 没有可提取的文字，可能是扫描件，请改用 Word 或先 OCR');
  }

  return { blocks, warnings, pages: totalPages };
}

module.exports = { parsePdf };
