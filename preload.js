'use strict';
const { contextBridge, ipcRenderer, webUtils, clipboard } = require('electron');

contextBridge.exposeInMainWorld('gaokao', {
  getInit: () => ipcRenderer.invoke('app:get-init'),
  saveSettings: (patch) => ipcRenderer.invoke('app:save-settings', patch),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('app:set-auto-launch', enabled),
  addHistory: (entry) => ipcRenderer.invoke('app:add-history', entry),
  saveEvents: (list) => ipcRenderer.invoke('app:save-events', list),
  exportData: () => ipcRenderer.invoke('app:export-data'),
  importData: () => ipcRenderer.invoke('app:import-data'),
  pickBackupDir: () => ipcRenderer.invoke('app:pick-backup-dir'),
  resetBackupDir: () => ipcRenderer.invoke('app:reset-backup-dir'),
  openBackupDir: () => ipcRenderer.invoke('app:open-backup-dir'),
  setFullScreen: (on) => ipcRenderer.invoke('window:set-fullscreen', on),
  setEggFullscreen: (on) => ipcRenderer.invoke('window:set-egg-fullscreen', on),
  setTimerFullscreen: (on) => ipcRenderer.invoke('window:set-timer-fullscreen', on),
  setClassFullscreen: (on) => ipcRenderer.invoke('window:set-class-fullscreen', on),
  pickTimerBackground: () => ipcRenderer.invoke('timer:pick-background'),
  deleteTimerBackground: (url) => ipcRenderer.invoke('timer:delete-background', url),
  pickEggVideo: (key) => ipcRenderer.invoke('egg:pick-video', key),
  clearEggVideo: (key) => ipcRenderer.invoke('egg:clear-video', key),
  getWeather: () => ipcRenderer.invoke('weather:get'),
  getWeatherHourly: () => ipcRenderer.invoke('weather:hourly'),
  getWeatherAdvice: () => ipcRenderer.invoke('weather:advice'),
  checkUpdate: () => ipcRenderer.invoke('app:check-update'),
  getUpdateHistory: () => ipcRenderer.invoke('app:update-history'),
  downloadUpdate: (urls) => ipcRenderer.invoke('app:download-update', urls),
  downloadUpdatePackage: (payload) => ipcRenderer.invoke('app:update-download', payload),
  installUpdate: (filePath) => ipcRenderer.invoke('app:install-update', filePath),
  deferInstall: (filePath) => ipcRenderer.invoke('app:defer-install', filePath),
  onUpdateProgress: (cb) => ipcRenderer.on('update:progress', (_e, data) => cb(data)),
  onUpdateDownloaded: (cb) => ipcRenderer.on('update:downloaded', (_e, data) => cb(data)),
  onUpdateError: (cb) => ipcRenderer.on('update:error', (_e, data) => cb(data)),
  openExternal: (url) => ipcRenderer.invoke('app:open-url', url),
  copyText: (text) => {
    try {
      clipboard.writeText(String(text == null ? '' : text));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },
  saveImage: (dataUrl, name) => ipcRenderer.invoke('app:save-image', dataUrl, name),
  log: (event, detail) => ipcRenderer.send('app:log', event, detail),
  setPetMode: (on) => ipcRenderer.invoke('window:set-pet-mode', on),
  changeScale: (delta) => ipcRenderer.invoke('window:change-scale', delta),
  openKnowledge: () => ipcRenderer.invoke('knowledge:open'),
  closeKnowledge: () => ipcRenderer.send('knowledge:close'),
  bankStatus: () => ipcRenderer.invoke('bank:status'),
  bankCheck: () => ipcRenderer.invoke('bank:check'),
  bankLoad: () => ipcRenderer.invoke('bank:load'),
  bankDownload: (subject) => ipcRenderer.invoke('bank:download', subject),
  bankRemove: (subject) => ipcRenderer.invoke('bank:remove', subject),
  bankOpenDir: () => ipcRenderer.invoke('bank:open-dir'),
  openClassroom: () => ipcRenderer.invoke('classroom:open'),
  openClassroomAdmin: () => ipcRenderer.invoke('classroom:open-admin'),
  closeClassroom: () => ipcRenderer.send('classroom:close'),
  openTimetable: () => ipcRenderer.invoke('timetable:open'),
  closeTimetable: () => ipcRenderer.send('timetable:close'),
  quit: () => ipcRenderer.send('app:quit'),
  onModeChanged: (cb) => ipcRenderer.on('mode:changed', (_e, data) => cb(data)),
  onSkinChanged: (cb) => ipcRenderer.on('skin:changed', (_e, data) => cb(data)),
  onScaleChanged: (cb) => ipcRenderer.on('scale:changed', (_e, data) => cb(data)),
  onDebugChanged: (cb) => ipcRenderer.on('debug:changed', (_e, data) => cb(data)),
  onDebugPreview: (cb) => ipcRenderer.on('debug:preview', () => cb()),

  /* 课堂助手 */
  getFilePath: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch (e) {
      return '';
    }
  },
  classroomGet: () => ipcRenderer.invoke('classroom:get'),
  classroomBuiltinBgs: () => ipcRenderer.invoke('classroom:builtin-bgs'),
  classroomAdminStatus: () => ipcRenderer.invoke('classroom:admin-status'),
  classroomAdminData: () => ipcRenderer.invoke('classroom:admin-data'),
  classroomAdminSetup: (password) => ipcRenderer.invoke('classroom:admin-setup', password),
  classroomAdminLogin: (password) => ipcRenderer.invoke('classroom:admin-login', password),
  classroomAdminLock: () => ipcRenderer.invoke('classroom:admin-lock'),
  classroomVipRedeem: (code) => ipcRenderer.invoke('classroom:vip-redeem', code),
  classroomChangePassword: (oldPassword, newPassword) => ipcRenderer.invoke('classroom:admin-change-password', oldPassword, newPassword),
  classroomImportRosters: (paths) => ipcRenderer.invoke('classroom:import-rosters', paths),
  classroomCreateRoster: (name, text) => ipcRenderer.invoke('classroom:create-roster', name, text),
  classroomDeleteRosters: (ids) => ipcRenderer.invoke('classroom:delete-rosters', ids),
  classroomRestoreRosters: (ids) => ipcRenderer.invoke('classroom:restore-rosters', ids),
  classroomSetActive: (id) => ipcRenderer.invoke('classroom:set-active', id),
  classroomRenameRoster: (id, name) => ipcRenderer.invoke('classroom:rename-roster', id, name),
  classroomDeleteRoster: (id) => ipcRenderer.invoke('classroom:delete-roster', id),
  classroomAddNames: (rosterId, text) => ipcRenderer.invoke('classroom:add-names', rosterId, text),
  classroomUpdateName: (rosterId, nameId, patch) => ipcRenderer.invoke('classroom:update-name', rosterId, nameId, patch),
  classroomRemoveName: (rosterId, nameId) => ipcRenderer.invoke('classroom:remove-name', rosterId, nameId),
  classroomResetCounts: (rosterId) => ipcRenderer.invoke('classroom:reset-counts', rosterId),
  classroomResetDraw: (rosterId) => ipcRenderer.invoke('classroom:reset-draw', rosterId),
  classroomDraw: (rosterId, count, options) => ipcRenderer.invoke('classroom:draw', rosterId, count, options),
  classroomClearHistory: () => ipcRenderer.invoke('classroom:clear-history'),
  classroomRestoreHistory: () => ipcRenderer.invoke('classroom:restore-history'),
  classroomSaveTimetable: (timetable) => ipcRenderer.invoke('classroom:save-timetable', timetable),
  classroomParseSheet: (filePath) => ipcRenderer.invoke('classroom:parse-sheet', filePath),
  adminSetDebug: (on) => ipcRenderer.invoke('admin:set-debug', on),
  adminTriggerDraw: () => ipcRenderer.invoke('admin:trigger-draw'),
  onAdminOpen: (cb) => ipcRenderer.on('admin:open', () => cb()),

  /* AI 大模型：配置 / 扫码添加 / 对话 / 联网热点 */
  aiConfig: () => ipcRenderer.invoke('ai:config'),
  aiSaveConfig: (patch) => ipcRenderer.invoke('ai:save-config', patch),
  aiOpenAuth: () => ipcRenderer.invoke('ai:open-auth'),
  aiStopClipboard: () => ipcRenderer.invoke('ai:stop-clipboard'),
  aiSaveKey: (key, providerId) => ipcRenderer.invoke('ai:save-key', key, providerId),
  aiClearKey: (providerId) => ipcRenderer.invoke('ai:clear-key', providerId),
  aiTest: () => ipcRenderer.invoke('ai:test'),
  aiListModels: () => ipcRenderer.invoke('ai:list-models'),
  aiHot: (refresh) => ipcRenderer.invoke('ai:hot', refresh),
  aiAsk: (payload) => ipcRenderer.invoke('ai:ask', payload),
  aiCancel: () => ipcRenderer.invoke('ai:cancel'),
  aiExportDoc: (payload) => ipcRenderer.invoke('ai:export-doc', payload),
  aiReadDoc: (payload) => ipcRenderer.invoke('ai:read-doc', payload),
  timetableAiImport: (payload) => ipcRenderer.invoke('timetable:ai-import', payload),

  /* 每日热点自动化：卡片读取、手动刷新、定时设置 */
  newsBrief: () => ipcRenderer.invoke('news:brief'),
  newsRefresh: () => ipcRenderer.invoke('news:refresh'),
  newsConfig: (patch) => ipcRenderer.invoke('news:config', patch),
  onNewsUpdated: (cb) => ipcRenderer.on('news:updated', (_e, data) => cb(data)),

  /* 测试版控制面板 */
  openTestPanel: () => ipcRenderer.invoke('test:open'),
  closeTestPanel: () => ipcRenderer.invoke('test:close'),
  testRun: (action) => ipcRenderer.invoke('test:run', action),
  testSeedData: (kind) => ipcRenderer.invoke('test:seed-data', kind),
  onTestAction: (cb) => ipcRenderer.on('test:action', (_e, action) => cb(action))
});
