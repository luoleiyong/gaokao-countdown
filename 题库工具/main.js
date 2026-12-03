'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, net } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const SUBJECTS = require('./lib/subjects');
const { validateBank, validateQuestion, clampText } = require('./lib/validate');
const bankIO = require('./lib/bank-io');
const ai = require('./lib/ai');
const { AI_PROVIDERS, providerOf } = require('./lib/ai-providers');

const APP_TITLE = '题库工坊';
const CONFIG_FILE = path.join(app.getPath('userData'), 'studio-config.json');
const UPDATE_REPO = 'luoleiyong/gaokao-countdown';
const UPDATE_TAG_PREFIX = 'bank-studio-v';
const UPDATE_API = 'https://api.github.com/repos/' + UPDATE_REPO + '/releases?per_page=30';
const UPDATE_FALLBACK = 'https://cdn.jsdelivr.net/gh/' + UPDATE_REPO + '@bank-studio/update/bank-version.json';
const UPDATE_PAGE = 'https://github.com/' + UPDATE_REPO + '/releases';

function versionParts(value) {
  return String(value || '').replace(/^v/i, '').split('.').map((x) => Number(x) || 0);
}
function compareVersion(a, b) {
  const x = versionParts(a);
  const y = versionParts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) ? 1 : -1;
  }
  return 0;
}
async function checkUpdate() {
  const current = app.getVersion();
  try {
    const res = await net.fetch(UPDATE_API, {
      headers: { 'User-Agent': 'BankStudio/' + current, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json();
    const releases = (Array.isArray(list) ? list : []).filter((item) => String(item && item.tag_name || '').startsWith(UPDATE_TAG_PREFIX));
    releases.sort((a, b) => compareVersion(b.tag_name, a.tag_name));
    const rel = releases[0];
    if (!rel) return { ok: true, current, latest: '', hasUpdate: false, pageUrl: UPDATE_PAGE };
    const latest = String(rel.tag_name).slice(UPDATE_TAG_PREFIX.length).replace(/^v/i, '');
    const asset = (Array.isArray(rel.assets) ? rel.assets : []).find((item) => /portable\.exe$/i.test(String(item.name || '')));
    return {
      ok: true,
      current,
      latest,
      hasUpdate: compareVersion(latest, current) > 0,
      notes: String(rel.body || '').slice(0, 2000),
      pageUrl: rel.html_url || UPDATE_PAGE,
      downloadUrl: asset ? asset.browser_download_url : '',
      publishedAt: rel.published_at || ''
    };
  } catch (e) {
    // GitHub API 不通时走 jsDelivr 上的版本公告，至少能提示新版本与发布页。
    const res = await net.fetch(UPDATE_FALLBACK, {
      headers: { 'User-Agent': 'BankStudio/' + current, Accept: 'application/json' },
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('检查更新失败（' + (e.message || '网络异常') + '）');
    const info = await res.json();
    const latest = String(info.version || '').replace(/^v/i, '');
    return {
      ok: true,
      current,
      latest,
      hasUpdate: !!latest && compareVersion(latest, current) > 0,
      notes: String(info.notes || '').slice(0, 2000),
      pageUrl: String(info.url || UPDATE_PAGE),
      downloadUrl: String(info.download || ''),
      publishedAt: String(info.updatedAt || '')
    };
  }
}


let mainWindow = null;
let config = { lastBankDir: '', lastSubject: '', ai: ai.aiDefaults() };

function readConfig() {
  try {
    config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
  } catch (_) {
    /* 首次运行没有配置文件 */
  }
  config.ai = ai.normalizeAiConfig(config.ai);
}

function writeConfig() {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch (_) {
    /* 配置写入失败不影响主流程 */
  }
}

function candidateBankDirs() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
  const list = [
    config.lastBankDir,
    path.resolve(__dirname, '..', '题库'),
    path.resolve(process.cwd(), '题库'),
    path.resolve(__dirname, '..', '..', '题库'),
    exeDir ? path.join(exeDir, '题库') : '',
    exeDir ? path.resolve(exeDir, '..', '题库') : '',
    exeDir ? path.resolve(exeDir, '..', '..', '题库') : '',
    path.join(appData, 'GaokaoCountdown', 'backups', '题库')
  ];
  const seen = new Set();
  return list.filter((item) => {
    const dir = String(item || '').trim();
    if (!dir) return false;
    const key = path.resolve(dir).toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return fs.existsSync(dir);
  });
}

function detectBankDirs() {
  const dirs = candidateBankDirs().map((dir) => bankIO.scanBankDir(dir)).filter((item) => item.ok);
  return { dirs, lastBankDir: config.lastBankDir || (dirs[0] && dirs[0].dir) || '' };
}

function decodeTextBuffer(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.slice(3).toString('utf8');
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.slice(2).toString('utf16le');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (_) {
    try {
      return new TextDecoder('gbk').decode(buffer);
    } catch (_e) {
      return buffer.toString('utf8');
    }
  }
}

function hydrateBankImages(bank, dir, subjectId) {
  const subject = SUBJECTS.BY_ID[subjectId];
  if (!subject || !bank) return {};
  const root = path.join(dir, subject.folder);
  const map = {};
  const walk = (items) => {
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || !item.img) continue;
      const file = path.join(root, ...String(item.img).replace(/\\/g, '/').split('/'));
      try {
        if (!fs.existsSync(file)) continue;
        const ext = path.extname(file).toLowerCase();
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
          : ext === '.webp' ? 'image/webp'
            : ext === '.gif' ? 'image/gif'
              : ext === '.bmp' ? 'image/bmp' : 'image/png';
        map[item.id] = 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64');
      } catch (_) {
        /* 缺图时留空，界面提示重新下载 */
      }
    }
  };
  walk(bank.judge);
  walk(bank.choice);
  return map;
}

function bankStats(bank) {
  const judge = Array.isArray(bank && bank.judge) ? bank.judge : [];
  const choice = Array.isArray(bank && bank.choice) ? bank.choice : [];
  let withImage = 0;
  let withWhy = 0;
  for (const item of [...judge, ...choice]) {
    if (item && item.img) withImage += 1;
    if (item && clampText(item.why, 500).length >= 5) withWhy += 1;
  }
  return { judge: judge.length, choice: choice.length, total: judge.length + choice.length, withImage, withWhy };
}

async function parseImportFile(filePath, options) {
  const ext = path.extname(filePath).toLowerCase();
  const buffer = fs.readFileSync(filePath);
  const opts = options || {};
  let blocks = [];
  let warnings = [];
  let pages = 0;
  if (ext === '.docx') {
    const result = await require('./lib/parse-docx').parseDocx(buffer);
    blocks = result.blocks;
    warnings = result.warnings || [];
  } else if (ext === '.pdf') {
    const result = await require('./lib/parse-pdf').parsePdf(buffer);
    blocks = result.blocks;
    warnings = result.warnings || [];
    pages = result.pages || 0;
  } else if (['.txt', '.md', '.markdown', '.text'].includes(ext)) {
    const result = require('./lib/parse-text').parseText(decodeTextBuffer(buffer));
    blocks = result.blocks;
    warnings = result.warnings || [];
  } else if (ext === '.doc') {
    throw new Error('暂不支持旧版 .doc，请用 Word 另存为 .docx 后再导入');
  } else {
    throw new Error('不支持的文件类型：' + ext + '，请选择 docx / pdf / txt / md');
  }

  const parsed = require('./lib/parse-questions').parseQuestions(blocks, {
    mode: opts.mode || 'auto',
    defaultType: opts.defaultType || 'auto',
    defaultLevel: [1, 2, 3].includes(Number(opts.defaultLevel)) ? Number(opts.defaultLevel) : 2
  });
  const questions = (parsed.questions || []).map((q, i) => ({ ...q, uid: 'q' + (i + 1) }));
  const stats = {
    total: questions.length,
    judge: questions.filter((q) => q.kind === 'judge').length,
    choice: questions.filter((q) => q.kind === 'choice').length,
    unknown: questions.filter((q) => q.kind !== 'judge' && q.kind !== 'choice').length,
    withAnswer: questions.filter((q) => q.answer !== null && q.answer !== undefined && q.answer !== '').length,
    withWhy: questions.filter((q) => String(q.why || '').trim().length >= 5).length,
    withHint: questions.filter((q) => String(q.hint || '').trim().length >= 3).length,
    withImage: questions.filter((q) => Array.isArray(q.images) && q.images.length).length
  };
  const aiText = blocks.map((block) => String(block && block.text || '').trim()).filter(Boolean).join('\n').slice(0, 20000);
  const aiTitle = (blocks.find((block) => String(block && block.text || '').trim()) || {}).text || path.basename(filePath, path.extname(filePath));
  return {
    ok: true,
    source: { name: path.basename(filePath), path: filePath, ext, pages },
    questions,
    warnings: [...warnings, ...(parsed.warnings || [])],
    stats,
    answerSection: parsed.answerSection || null,
    answerOnly: !!parsed.answerOnly,
    aiText,
    aiTitle: String(aiTitle).trim().slice(0, 100)
  };
}

async function exportDocxFile(dir, subjectId, filePath) {
  const info = bankIO.readBank(dir, subjectId);
  if (!info.exists) throw new Error('该学科还没有 bank.json，请先导出题库');
  const { buildDocxBuffer } = require('./lib/export-docx');
  const buffer = await buildDocxBuffer(info.bank, dir, subjectId);
  fs.writeFileSync(filePath, buffer);
  return { ok: true, path: filePath, bytes: buffer.length };
}

async function exportPdfFile(dir, subjectId, filePath) {
  const info = bankIO.readBank(dir, subjectId);
  if (!info.exists) throw new Error('该学科还没有 bank.json，请先导出题库');
  const { buildPrintHtml } = require('./lib/export-html');
  const html = buildPrintHtml(info.bank, dir, subjectId);
  const tmpFile = path.join(os.tmpdir(), 'bank-studio-print-' + Date.now() + '.html');
  fs.writeFileSync(tmpFile, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  try {
    await win.loadFile(tmpFile);
    await new Promise((resolve) => setTimeout(resolve, 350));
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { marginType: 'default' }
    });
    fs.writeFileSync(filePath, pdf);
    return { ok: true, path: filePath, bytes: pdf.length };
  } finally {
    try { win.destroy(); } catch (_) { /* 已关闭 */ }
    try { fs.unlinkSync(tmpFile); } catch (_) { /* 临时文件可能已被清理 */ }
  }
}

function runManifest(dir) {
  return new Promise((resolve) => {
    const script = path.join(dir, 'build-manifest.js');
    if (!fs.existsSync(script)) {
      resolve({ ok: false, message: '该题库目录没有 build-manifest.js，无法重建清单' });
      return;
    }
    const child = spawn(process.execPath, [script], {
      cwd: dir,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      windowsHide: true
    });
    let output = '';
    child.stdout.on('data', (d) => { output += d.toString(); });
    child.stderr.on('data', (d) => { output += d.toString(); });
    child.on('error', (e) => resolve({ ok: false, message: e.message, output }));
    child.on('close', (code) => resolve({ ok: code === 0, code, output }));
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 1120,
    minHeight: 720,
    frame: false,
    show: false,
    backgroundColor: '#f3ede1',
    title: APP_TITLE,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

function registerIpc() {
  ipcMain.handle('studio:app-info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    userData: app.getPath('userData'),
    configFile: CONFIG_FILE,
    defaultBankDir: path.resolve(__dirname, '..', '题库')
  }));

  ipcMain.handle('studio:check-update', async () => {
    try {
      return await checkUpdate();
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('studio:open-url', (_event, target) => {
    const url = String(target || '');
    if (!/^https:\/\/github\.com\/luoleiyong\/gaokao-countdown(\/|$)/.test(url)) {
      return { ok: false, error: '只允许打开发布页' };
    }
    shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('studio:detect-bank-dirs', () => detectBankDirs());

  ipcMain.handle('studio:pick-bank-dir', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择题库目录（包含十科学科文件夹）',
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    const dir = result.filePaths[0];
    const scan = bankIO.scanBankDir(dir);
    config.lastBankDir = dir;
    writeConfig();
    return scan;
  });

  ipcMain.handle('studio:scan-bank-dir', (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    if (!dir) throw new Error('题库目录为空');
    const scan = bankIO.scanBankDir(dir);
    if (payload && payload.remember !== false) {
      config.lastBankDir = dir;
      writeConfig();
    }
    return scan;
  });

  ipcMain.handle('studio:pick-import-file', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择要导入的文档',
      properties: ['openFile'],
      filters: [
        { name: '支持的文档', extensions: ['docx', 'pdf', 'txt', 'md'] },
        { name: 'Word 文档', extensions: ['docx'] },
        { name: 'PDF', extensions: ['pdf'] },
        { name: '文本', extensions: ['txt', 'md'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) return null;
    const filePath = result.filePaths[0];
    return { path: filePath, name: path.basename(filePath), ext: path.extname(filePath).toLowerCase() };
  });

  ipcMain.handle('studio:parse-file', async (_event, payload) => {
    const filePath = String((payload && payload.filePath) || '').trim();
    if (!filePath) throw new Error('没有选择文件');
    if (!fs.existsSync(filePath)) throw new Error('文件不存在：' + filePath);
    return parseImportFile(filePath, payload && payload.options);
  });

  ipcMain.handle('studio:parse-text', async (_event, payload) => {
    const text = String((payload && payload.text) || '');
    if (!text.trim()) throw new Error('请先粘贴题目文本');
    const result = require('./lib/parse-text').parseText(text);
    const parsed = require('./lib/parse-questions').parseQuestions(result.blocks, {
      mode: (payload.options && payload.options.mode) || 'auto',
      defaultType: (payload.options && payload.options.defaultType) || 'auto',
      defaultLevel: [1, 2, 3].includes(Number(payload.options && payload.options.defaultLevel))
        ? Number(payload.options.defaultLevel) : 2
    });
    const questions = (parsed.questions || []).map((q, i) => ({ ...q, uid: 'q' + (i + 1) }));
    const stats = {
      total: questions.length,
      judge: questions.filter((q) => q.kind === 'judge').length,
      choice: questions.filter((q) => q.kind === 'choice').length,
      unknown: questions.filter((q) => q.kind !== 'judge' && q.kind !== 'choice').length,
      withAnswer: questions.filter((q) => q.answer !== null && q.answer !== undefined && q.answer !== '').length,
      withWhy: questions.filter((q) => String(q.why || '').trim().length >= 5).length,
      withHint: questions.filter((q) => String(q.hint || '').trim().length >= 3).length,
      withImage: questions.filter((q) => Array.isArray(q.images) && q.images.length).length
    };
    const aiTitle = (text.split(/\r?\n/).find((line) => line.trim()) || '粘贴文本').trim().slice(0, 100);
    return {
      ok: true,
      source: { name: '粘贴文本', path: '', ext: '.txt', pages: 0 },
      questions,
      warnings: [...(result.warnings || []), ...(parsed.warnings || [])],
      stats,
      answerSection: parsed.answerSection || null,
      answerOnly: !!parsed.answerOnly,
      aiText: text.slice(0, 20000),
      aiTitle
    };
  });

  ipcMain.handle('studio:pick-image', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择题目配图',
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }]
    });
    if (result.canceled || !result.filePaths.length) return null;
    const file = result.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > 3 * 1024 * 1024) throw new Error('图片超过 3 MB，题库规范不允许');
    const ext = path.extname(file).toLowerCase();
    const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
      : ext === '.webp' ? 'image/webp'
        : ext === '.gif' ? 'image/gif'
          : ext === '.bmp' ? 'image/bmp' : 'image/png';
    return {
      id: 'img' + Date.now(),
      name: path.basename(file),
      mime,
      size: stat.size,
      dataUrl: 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64')
    };
  });

  ipcMain.handle('studio:read-bank', (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    const subjectId = SUBJECTS.normalizeId(payload && payload.subject);
    const info = bankIO.readBank(dir, subjectId);
    if (!info.exists) return { exists: false, path: info.path, bank: null, stats: null, images: {} };
    const validation = validateBank(info.bank, subjectId, { rootDir: dir, checkImages: true });
    return {
      exists: true,
      path: info.path,
      bank: info.bank,
      stats: bankStats(info.bank),
      images: hydrateBankImages(info.bank, dir, subjectId),
      validation
    };
  });

  ipcMain.handle('studio:validate-questions', (_event, payload) => {
    const questions = Array.isArray(payload && payload.questions) ? payload.questions : [];
    const result = questions.map((q) => ({
      uid: q.uid,
      errors: validateQuestion(q, payload && payload.subject)
    }));
    return {
      valid: result.every((item) => item.errors.length === 0),
      results: result,
      invalid: result.filter((item) => item.errors.length).length
    };
  });

  ipcMain.handle('studio:export-bank', (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    const subjectId = SUBJECTS.normalizeId(payload && payload.subject);
    if (!dir || !fs.existsSync(dir)) throw new Error('题库目录不存在，请重新检测');
    if (!SUBJECTS.BY_ID[subjectId]) throw new Error('请选择学科');
    const questions = Array.isArray(payload && payload.questions) ? payload.questions : [];
    if (!questions.length) throw new Error('没有可导出的题目');

    const existing = bankIO.readBank(dir, subjectId).bank;
    const built = bankIO.buildBank({
      existing,
      questions,
      subject: subjectId,
      mergeMode: payload && payload.mergeMode
    });
    let validation = validateBank(built.bank, subjectId, { checkImages: false });
    if (!validation.valid) {
      return { ok: false, errors: validation.errors, warnings: validation.warnings, skipped: built.skipped };
    }
    const images = bankIO.writeImages(dir, subjectId, built.items);
    validation = validateBank(built.bank, subjectId, { rootDir: dir, checkImages: true });
    if (!validation.valid) {
      return { ok: false, errors: validation.errors, warnings: validation.warnings, skipped: built.skipped };
    }
    const file = bankIO.writeBankFile(dir, subjectId, built.bank);
    const newJudge = built.items.filter((item) => /-j\d+$/.test(item.id)).length;
    const newChoice = built.items.filter((item) => /-c\d+$/.test(item.id)).length;
    return {
      ok: true,
      path: file,
      stats: bankStats(built.bank),
      added: { judge: newJudge, choice: newChoice },
      skipped: built.skipped,
      warnings: validation.warnings,
      images,
      version: built.bank.version
    };
  });

  ipcMain.handle('studio:rebuild-manifest', async (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    if (!dir) throw new Error('题库目录为空');
    return runManifest(dir);
  });

  ipcMain.handle('studio:export-docx', async (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    const subjectId = SUBJECTS.normalizeId(payload && payload.subject);
    const subject = SUBJECTS.BY_ID[subjectId];
    if (!subject) throw new Error('请选择学科');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 Word 核对稿',
      defaultPath: path.join(dir || app.getPath('documents'), subject.folder + '题库核对稿-' + new Date().toISOString().slice(0, 10) + '.docx'),
      filters: [{ name: 'Word 文档', extensions: ['docx'] }]
    });
    if (result.canceled || !result.filePath) return null;
    return exportDocxFile(dir, subjectId, result.filePath);
  });

  ipcMain.handle('studio:export-pdf', async (_event, payload) => {
    const dir = String((payload && payload.dir) || '').trim();
    const subjectId = SUBJECTS.normalizeId(payload && payload.subject);
    const subject = SUBJECTS.BY_ID[subjectId];
    if (!subject) throw new Error('请选择学科');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出 PDF 核对稿',
      defaultPath: path.join(dir || app.getPath('documents'), subject.folder + '题库核对稿-' + new Date().toISOString().slice(0, 10) + '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return null;
    return exportPdfFile(dir, subjectId, result.filePath);
  });

  ipcMain.handle('studio:open-path', (_event, payload) => {
    const target = String((payload && payload.path) || '').trim();
    if (!target) return { ok: false };
    return shell.openPath(target).then((message) => ({ ok: !message, message }));
  });

  ipcMain.handle('studio:reveal-path', (_event, payload) => {
    const target = String((payload && payload.path) || '').trim();
    if (target) shell.showItemInFolder(target);
    return { ok: true };
  });

  ipcMain.handle('studio:ai-config', () => ({ ok: true, ...ai.publicConfig(config.ai) }));

  ipcMain.handle('studio:ai-save-config', (_event, payload) => {
    const p = payload && typeof payload === 'object' ? payload : {};
    if (typeof p.enabled === 'boolean') config.ai.enabled = p.enabled;
    if (typeof p.provider === 'string' && AI_PROVIDERS.some((item) => item.id === p.provider)) {
      config.ai.provider = p.provider;
      const provider = providerOf(p.provider);
      if (typeof p.baseUrl !== 'string') config.ai.baseUrl = provider.baseUrl || '';
      if (typeof p.model !== 'string') config.ai.model = provider.model || '';
    }
    if (typeof p.baseUrl === 'string') {
      const raw = p.baseUrl.trim();
      if (raw) {
        const normalized = ai.normalizeBase(raw);
        if (!normalized) {
          return { ok: false, error: '接口地址要以 http:// 或 https:// 开头，例如 https://api.example.com/v1/' };
        }
        config.ai.baseUrl = normalized;
      } else {
        const provider = providerOf(config.ai.provider);
        config.ai.baseUrl = provider.baseUrl || '';
      }
    }
    if (typeof p.model === 'string') {
      const model = p.model.trim().slice(0, 80);
      config.ai.model = model || (providerOf(config.ai.provider).model || '');
    }
    const provider = providerOf(config.ai.provider);
    config.ai.model = String(config.ai.model || provider.model || '').trim();
    writeConfig();
    return { ok: true, ...ai.publicConfig(config.ai) };
  });

  ipcMain.handle('studio:ai-save-key', (_event, payload) => {
    const p = payload && typeof payload === 'object' ? payload : {};
    const providerId = AI_PROVIDERS.some((item) => item.id === p.provider) ? p.provider : config.ai.provider;
    const value = String(p.key || '').replace(/\s+/g, '');
    if (!value) {
      ai.rememberKey(config.ai, providerId, '');
      writeConfig();
      return { ok: true, ...ai.publicConfig(config.ai) };
    }
    if (value.length < 8) return { ok: false, error: 'API Key 太短，请确认复制完整' };
    if (/[^A-Za-z0-9_.:\-]/.test(value)) return { ok: false, error: 'API Key 里有异常字符，请重新复制' };
    ai.rememberKey(config.ai, providerId, value);
    writeConfig();
    return { ok: true, ...ai.publicConfig(config.ai) };
  });

  ipcMain.handle('studio:ai-clear-key', () => {
    ai.rememberKey(config.ai, config.ai.provider, '');
    writeConfig();
    return { ok: true, ...ai.publicConfig(config.ai) };
  });

  ipcMain.handle('studio:ai-test', async () => {
    try {
      return await ai.testConnection(config.ai);
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('studio:ai-enhance', async (_event, payload) => {
    try {
      if (!config.ai.enabled) return { ok: false, error: 'AI 辅助还没开启，请先在 AI 设置里启用' };
      return await ai.enhanceQuestions(config.ai, payload || {});
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  ipcMain.handle('studio:window', (_event, action) => {
    if (!mainWindow) return { maximized: false };
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'close') mainWindow.close();
    return { maximized: mainWindow.isMaximized() };
  });
}

app.whenReady().then(() => {
  readConfig();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
