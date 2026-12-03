'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('bankStudio', {
  pathForFile: (file) => webUtils.getPathForFile(file),
  appInfo: () => ipcRenderer.invoke('studio:app-info'),
  detectBankDirs: () => ipcRenderer.invoke('studio:detect-bank-dirs'),
  pickBankDir: () => ipcRenderer.invoke('studio:pick-bank-dir'),
  scanBankDir: (dir, remember) => ipcRenderer.invoke('studio:scan-bank-dir', { dir, remember }),
  pickImportFile: () => ipcRenderer.invoke('studio:pick-import-file'),
  parseFile: (filePath, options) => ipcRenderer.invoke('studio:parse-file', { filePath, options }),
  parseText: (text, options) => ipcRenderer.invoke('studio:parse-text', { text, options }),
  pickImage: () => ipcRenderer.invoke('studio:pick-image'),
  readBank: (dir, subject) => ipcRenderer.invoke('studio:read-bank', { dir, subject }),
  validateQuestions: (questions, subject) => ipcRenderer.invoke('studio:validate-questions', { questions, subject }),
  exportBank: (payload) => ipcRenderer.invoke('studio:export-bank', payload),
  rebuildManifest: (dir) => ipcRenderer.invoke('studio:rebuild-manifest', { dir }),
  exportDocx: (dir, subject) => ipcRenderer.invoke('studio:export-docx', { dir, subject }),
  exportPdf: (dir, subject) => ipcRenderer.invoke('studio:export-pdf', { dir, subject }),
  aiConfig: () => ipcRenderer.invoke('studio:ai-config'),
  aiSaveConfig: (payload) => ipcRenderer.invoke('studio:ai-save-config', payload),
  aiSaveKey: (key, provider) => ipcRenderer.invoke('studio:ai-save-key', { key, provider }),
  aiClearKey: () => ipcRenderer.invoke('studio:ai-clear-key'),
  aiTest: () => ipcRenderer.invoke('studio:ai-test'),
  aiEnhance: (payload) => ipcRenderer.invoke('studio:ai-enhance', payload),
  checkUpdate: () => ipcRenderer.invoke('studio:check-update'),
  openUrl: (url) => ipcRenderer.invoke('studio:open-url', url),
  openPath: (target) => ipcRenderer.invoke('studio:open-path', { path: target }),
  revealPath: (target) => ipcRenderer.invoke('studio:reveal-path', { path: target }),
  windowAction: (action) => ipcRenderer.invoke('studio:window', action)
});
