'use strict';

// 直接解析 docx（OOXML）里的 word/document.xml，不依赖 mammoth。
// 目标：按文档顺序产出段落 block，并保留段落里的图片（dataUrl）。
// 返回 { blocks, warnings }，block = { text, images, page, source }。
//
// 支持的 OOXML 元素：
//   w:p / w:t / m:t（OMML 公式文本）/ w:tab / w:br / w:cr
//   w:tbl / w:tr / w:tc（按行列展平成一行 block，单元格用 \t 分隔）
//   a:blip r:embed、v:imagedata r:id（图片）
// 忽略页眉页脚；emf / wmf 矢量图跳过并记 warning。

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const JSZip = require('jszip');

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff'
};

const VECTOR_EXT = new Set(['emf', 'wmf']);

// Windows 自带 System.Drawing 可以把 EMF / WMF 渲染成 PNG；
// 用一次 PowerShell 批量转换，避免每张图启动一个进程。
function convertVectorImages(images, tempDir, warnings) {
  const converted = new Map();
  if (!images.length) return converted;
  if (process.platform !== 'win32') {
    warnings.push('当前系统不支持 EMF / WMF 转换，矢量图已跳过');
    return converted;
  }
  const ps1 = path.join(tempDir, 'convert.ps1');
  const jobs = images.map((image) => image._vector).filter(Boolean);
  const lines = [
    'Add-Type -AssemblyName System.Drawing',
    '$ErrorActionPreference = "Continue"',
    '$jobs = @(',
    ...jobs.map((job) => "  @{ src = '" + job.src.replace(/'/g, "''") + "'; out = '" + job.out.replace(/'/g, "''") + "' },")
  ];
  lines[lines.length - 1] = lines[lines.length - 1].replace(/,$/, '');
  lines.push(')');
  lines.push('foreach ($j in $jobs) {');
  lines.push('  try {');
  lines.push('    $mf = New-Object System.Drawing.Imaging.Metafile($j.src)');
  lines.push('    $w = [double]$mf.Width; $h = [double]$mf.Height');
  lines.push('    if ($w -gt 1400) { $scale = 1400.0 / $w; $w = 1400; $h = $h * $scale }');
  lines.push('    if ($w -lt 1 -or $h -lt 1) { throw "empty metafile" }');
  lines.push('    $bmp = New-Object System.Drawing.Bitmap([int]$w, [int]$h)');
  lines.push('    $g = [System.Drawing.Graphics]::FromImage($bmp)');
  lines.push('    $g.Clear([System.Drawing.Color]::White)');
  lines.push('    $g.DrawImage($mf, 0, 0, [int]$w, [int]$h)');
  lines.push('    $bmp.Save($j.out, [System.Drawing.Imaging.ImageFormat]::Png)');
  lines.push('    $g.Dispose(); $bmp.Dispose(); $mf.Dispose()');
  lines.push('  } catch { Write-Output ("FAIL " + $j.src + " " + $_.Exception.Message) }');
  lines.push('}');
  fs.writeFileSync(ps1, '\uFEFF' + lines.join('\r\n'), 'utf8');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], {
    windowsHide: true,
    timeout: 120000,
    encoding: 'utf8'
  });
  for (const job of jobs) {
    try {
      if (!fs.existsSync(job.out)) continue;
      const data = fs.readFileSync(job.out);
      if (!data.length) continue;
      converted.set(job.out, {
        dataUrl: 'data:image/png;base64,' + data.toString('base64'),
        size: data.length
      });
    } catch (_) {
      /* 单张失败不影响其他图片 */
    }
  }
  if (result && result.status !== 0 && !converted.size) {
    warnings.push('EMF / WMF 图片转换失败，矢量图已跳过');
  }
  return converted;
}

// 把 XML 实体（命名实体 + 十进制 / 十六进制数字实体）解码成普通字符。
function decodeEntities(str) {
  return String(str == null ? '' : str).replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (all, code) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const num = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(num)) return all;
      try {
        return String.fromCodePoint(num);
      } catch (_) {
        return all;
      }
    }
    switch (code) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      default: return all;
    }
  });
}

// 从标签字符串里取出标签名、是否闭合、是否自闭合、属性表。
function parseTag(raw) {
  const closing = /^<\//.test(raw);
  const selfClosing = /\/>$/.test(raw);
  const body = raw.slice(closing ? 2 : 1, raw.length - (selfClosing ? 2 : 1));
  const nameMatch = body.match(/^\s*([A-Za-z_][\w:.-]*)/);
  const name = nameMatch ? nameMatch[1] : '';
  const attrs = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = attrRe.exec(body))) {
    attrs[m[1]] = decodeEntities(m[3] != null ? m[3] : m[4]);
  }
  return { closing, selfClosing, name, attrs };
}

// 顺序扫描 XML：文本节点交给 onText，标签交给 onTag，保证文档顺序。
function scanXml(xml, onText, onTag) {
  const src = String(xml || '').replace(/<!--[\s\S]*?-->/g, '');
  const tagRe = /<(?:"[^"]*"|'[^']*'|[^>"'])*>/g;
  let last = 0;
  let m;
  while ((m = tagRe.exec(src))) {
    if (m.index > last) onText(src.slice(last, m.index));
    onTag(m[0]);
    last = m.index + m[0].length;
  }
  if (last < src.length) onText(src.slice(last));
}

// 解析 word/_rels/document.xml.rels，得到 rId → zip 内图片路径。
function parseRels(xml) {
  const map = {};
  const re = /<Relationship\b[^>]*>/g;
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const attrs = parseTag(m[0]).attrs;
    if (!attrs.Id || !attrs.Target) continue;
    map[attrs.Id] = { path: resolveMediaPath(attrs.Target), type: attrs.Type || '' };
  }
  return map;
}

// 关系里的 Target 是相对 word/ 的路径，统一成 zip 内路径。
function resolveMediaPath(target) {
  let p = String(target || '').replace(/\\/g, '/').trim();
  try {
    p = decodeURIComponent(p);
  } catch (_) {
    /* 保持原样 */
  }
  if (p.startsWith('/')) p = p.slice(1);
  else p = 'word/' + p;
  return path.posix.normalize(p);
}

// 扫描 document.xml，产出带图片引用（rId）的 block。
function scanDocument(xml) {
  const blocks = [];
  let pDepth = 0;
  let para = null;
  let paraCount = 0;
  let tblDepth = 0;
  let row = null;
  let cell = null;
  let inWt = false;
  let inMt = false;
  const orphanWarnings = [];

  function appendText(value) {
    if (!value) return;
    if (pDepth > 0 && para) para.text += value;
    else if (cell) cell.texts.push(value);
  }

  function addImageRef(rId) {
    if (!rId) return;
    const ref = { rId, para: paraCount || 1 };
    if (pDepth > 0 && para) para.images.push(ref);
    else if (cell) cell.images.push(ref);
    else orphanWarnings.push('有一段图片没有落在段落里，已跳过');
  }

  function finalizePara() {
    if (!para) return;
    const text = para.text;
    const images = para.images;
    if (tblDepth > 0) {
      if (cell) {
        if (text.trim()) cell.texts.push(text);
        if (images.length) cell.images.push(...images);
      }
    } else if (text.trim() || images.length) {
      blocks.push({ text, images, page: 1, source: 'docx' });
    }
    para = null;
  }

  function finalizeRow() {
    if (!row) return;
    const text = row.cells
      .map((c) => c.texts.join(' ').replace(/\s+/g, ' ').trim())
      .join('\t');
    const images = [];
    for (const c of row.cells) images.push(...c.images);
    if (text.trim() || images.length) {
      blocks.push({ text, images, page: 1, source: 'docx' });
    }
    row = null;
  }

  scanXml(
    xml,
    (text) => {
      if (inWt || inMt) appendText(decodeEntities(text));
    },
    (raw) => {
      const tag = parseTag(raw);
      const name = tag.name;
      if (!name) return;

      if (tag.closing) {
        switch (name) {
          case 'w:t': inWt = false; break;
          case 'm:t': inMt = false; break;
          case 'w:p':
            pDepth = Math.max(0, pDepth - 1);
            if (pDepth === 0) finalizePara();
            break;
          case 'w:tc':
            if (tblDepth === 1 && row && cell) {
              row.cells.push(cell);
              cell = null;
            }
            break;
          case 'w:tr':
            if (tblDepth === 1) finalizeRow();
            break;
          case 'w:tbl':
            tblDepth = Math.max(0, tblDepth - 1);
            break;
          default:
            break;
        }
        return;
      }

      switch (name) {
        case 'w:t':
          if (!tag.selfClosing) inWt = true;
          break;
        case 'm:t':
          if (!tag.selfClosing) inMt = true;
          break;
        case 'w:tab':
          appendText('\t');
          break;
        case 'w:br':
        case 'w:cr':
          appendText('\n');
          break;
        case 'w:p':
          paraCount += 1;
          if (!tag.selfClosing) {
            pDepth += 1;
            if (pDepth === 1) para = { text: '', images: [] };
          }
          break;
        case 'w:tbl':
          if (!tag.selfClosing) tblDepth += 1;
          break;
        case 'w:tr':
          if (!tag.selfClosing && tblDepth === 1) row = { cells: [] };
          break;
        case 'w:tc':
          if (!tag.selfClosing && tblDepth === 1) cell = { texts: [], images: [] };
          break;
        case 'a:blip':
          addImageRef(tag.attrs['r:embed']);
          break;
        case 'v:imagedata':
          addImageRef(tag.attrs['r:id']);
          break;
        default:
          break;
      }
    }
  );

  return { blocks, warnings: orphanWarnings };
}

// 用 zip 里的 word/media 文件把 rId 引用换成 dataUrl 图片对象。
async function resolveImages(blocks, rels, zip, warnings, tempDir) {
  const cache = new Map();
  const vectorJobs = [];
  let vectorSeq = 0;

  async function resolveOne(ref) {
    const rel = rels[ref.rId];
    if (!rel) {
      warnings.push('第 ' + ref.para + ' 段引用的图片关系 ' + ref.rId + ' 不存在，已跳过');
      return null;
    }
    if (cache.has(rel.path)) return cache.get(rel.path);

    const ext = path.posix.extname(rel.path).toLowerCase().replace('.', '');
    const mime = MIME_BY_EXT[ext];
    if (!mime && !VECTOR_EXT.has(ext)) {
      warnings.push('第 ' + ref.para + ' 段有一张不支持的图片（' + (ext || '未知格式') + '），已跳过');
      cache.set(rel.path, null);
      return null;
    }
    const file = zip.file(rel.path);
    if (!file) {
      warnings.push('第 ' + ref.para + ' 段引用的图片文件缺失：' + rel.path + '，已跳过');
      cache.set(rel.path, null);
      return null;
    }
    const data = await file.async('nodebuffer');
    if (VECTOR_EXT.has(ext)) {
      vectorSeq += 1;
      const src = path.join(tempDir, 'v' + vectorSeq + '.' + ext);
      const out = path.join(tempDir, 'v' + vectorSeq + '.png');
      fs.writeFileSync(src, data);
      const image = {
        name: path.posix.basename(rel.path),
        mime: 'image/png',
        dataUrl: '',
        size: data.length,
        _vector: { src, out, para: ref.para, ext }
      };
      cache.set(rel.path, image);
      vectorJobs.push(image);
      return image;
    }
    const image = {
      name: path.posix.basename(rel.path),
      mime,
      dataUrl: 'data:' + mime + ';base64,' + data.toString('base64'),
      size: data.length
    };
    cache.set(rel.path, image);
    return image;
  }

  for (const block of blocks) {
    if (!Array.isArray(block.images) || !block.images.length) {
      block.images = [];
      continue;
    }
    const images = [];
    for (const ref of block.images) {
      const image = await resolveOne(ref);
      if (image) images.push({ ...image });
    }
    block.images = images;
  }

  if (vectorJobs.length) {
    const converted = convertVectorImages(vectorJobs, tempDir, warnings);
    for (const block of blocks) {
      if (!Array.isArray(block.images) || !block.images.length) continue;
      for (const image of block.images) {
        if (!image || !image._vector) continue;
        const png = converted.get(image._vector.out);
        if (png) {
          image.name = String(image.name || 'image').replace(/\.(emf|wmf)$/i, '.png');
          image.mime = 'image/png';
          image.dataUrl = png.dataUrl;
          image.size = png.size;
        } else {
          warnings.push('第 ' + image._vector.para + ' 段有一张 ' + String(image._vector.ext || '').toUpperCase() + ' 矢量图转换失败，已跳过');
        }
        delete image._vector;
      }
      block.images = block.images.filter((image) => image && image.dataUrl);
    }
  }

  return blocks.filter((block) => String(block.text || '').trim() || block.images.length);
}

async function parseDocx(buffer) {
  if (!buffer || !buffer.length) throw new Error('docx 文件为空');
  const zip = await JSZip.loadAsync(buffer);

  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('不是有效的 docx：缺少 word/document.xml');

  const xml = await docFile.async('string');
  const relsFile = zip.file('word/_rels/document.xml.rels');
  const rels = relsFile ? parseRels(await relsFile.async('string')) : {};

  const scanned = scanDocument(xml);
  const warnings = scanned.warnings.slice();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bank-docx-'));
  let blocks;
  try {
    blocks = await resolveImages(scanned.blocks, rels, zip, warnings, tempDir);
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (_) { /* 临时目录清理失败不影响解析 */ }
  }

  if (!blocks.length) {
    warnings.push('文档里没有解析到文字或图片，请确认内容在正文中');
  }

  return { blocks, warnings };
}

module.exports = { parseDocx };
