const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('kacaAPI', {
  // Storage & Prefs
  loadStorage: (fileName, fallback) => ipcRenderer.invoke('storage:load', fileName, fallback),
  saveStorage: (fileName, data) => ipcRenderer.invoke('storage:save', fileName, data),
  getPrefs: () => ipcRenderer.invoke('prefs:get-all'),
  setPref: (key, value) => ipcRenderer.invoke('prefs:set', key, value),
  onPrefsUpdated: (cb) => ipcRenderer.on('prefs:updated', (_e, prefs) => cb(prefs)),

  // Mascot Window Actions
  mascotDragStart: () => ipcRenderer.send('mascot:drag-start'),
  mascotDragEnd: () => ipcRenderer.send('mascot:drag-end'),
  mascotContextMenu: () => ipcRenderer.send('mascot:context-menu'),
  updateMascotState: (state) => ipcRenderer.send('mascot:update-state', state),
  triggerCelebrate: (badge) => ipcRenderer.send('mascot:trigger-celebrate', badge),
  triggerMascotAction: (payload) => ipcRenderer.send('mascot:trigger-action', payload),

  // Mascot Listeners
  onMascotCelebrate: (cb) => ipcRenderer.on('mascot:celebrate', () => cb()),
  onMascotSquish: (cb) => ipcRenderer.on('mascot:squish', () => cb()),
  onMascotFlashBadge: (cb) => ipcRenderer.on('mascot:flash-badge', (_e, d) => cb(d)),
  onMascotSetOpen: (cb) => ipcRenderer.on('mascot:set-open', (_e, d) => cb(d)),
  onMascotSetScale: (cb) => ipcRenderer.on('mascot:set-scale', (_e, s) => cb(s)),
  onMascotState: (cb) => ipcRenderer.on('mascot:state', (_e, s) => cb(s)),
  onMascotAction: (cb) => ipcRenderer.on('mascot:action', (_e, d) => cb(d)),
  onMascotSleepStart: (cb) => ipcRenderer.on('mascot:sleep-start', () => cb()),
  onMascotSleepWake: (cb) => ipcRenderer.on('mascot:sleep-wake', () => cb()),
  onMascotAgyState: (cb) => ipcRenderer.on('mascot:agy-state', (_e, d) => cb(d)),
  onMascotGrenadeExit: (cb) => ipcRenderer.on('mascot:grenade-exit', () => cb()),

  // Windows Background Media (SMTC) & Multi-Platform Media Launcher
  getMediaState: () => ipcRenderer.invoke('media:get-state'),
  sendMediaCmd: (cmd) => ipcRenderer.send('media:cmd', cmd),
  launchLocalYtm: () => ipcRenderer.send('media:launch-ytm'),
  launchMediaPlatform: (platform) => ipcRenderer.send('media:launch-platform', platform),
  onMediaUpdated: (cb) => ipcRenderer.on('media:updated', (_e, d) => cb(d)),

  // Pusat Kontrol Hardware (Volume, Brightness, Wi-Fi, Bluetooth)
  getControlState: () => ipcRenderer.invoke('control:get-state'),
  sendControlCmd: (cmd) => ipcRenderer.send('control:cmd', cmd),
  onControlUpdated: (cb) => ipcRenderer.on('control:updated', (_e, d) => cb(d)),

  // Hub Window Actions
  closeHub: () => ipcRenderer.send('hub:close-req'),
  sleepApp: () => ipcRenderer.send('hub:sleep-req'),
  quitApp: () => ipcRenderer.send('hub:quit-req'),
  uninstallApp: () => ipcRenderer.send('hub:uninstall-req'),
  setHubTab: (tab, expanded) => ipcRenderer.send('hub:set-tab', { tab, expanded }),
  setCapsuleDrag: (dragging) => ipcRenderer.send('hub:capsule-drag', Boolean(dragging)),

  // Auto-Updater (STD-01)
  getUpdaterInfo: () => ipcRenderer.invoke('updater:get-info'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  cancelUpdate: () => ipcRenderer.invoke('updater:cancel'),
  onUpdaterStatus: (cb) => ipcRenderer.on('updater:status', (_e, st) => cb(st)),

  // Hub Listeners
  onHubPrepareOpen: (cb) => ipcRenderer.on('hub:prepare-open', (_e, d) => cb(d)),
  hubPrepared: (reqId) => ipcRenderer.send('hub:prepared', reqId),
  onHubOpen: (cb) => ipcRenderer.on('hub:open', (_e, d) => cb(d)),
  onHubClose: (cb) => ipcRenderer.on('hub:close', (_e, d) => cb(d)),
  onHubLayoutMeta: (cb) => ipcRenderer.on('hub:layout-meta', (_e, d) => cb(d)),
  onHubSwitchTab: (cb) => ipcRenderer.on('hub:switch-tab', (_e, tab) => cb(tab)),
  onMenuTogglePomo: (cb) => ipcRenderer.on('menu:toggle-pomo', () => cb()),
  onMenuStopAmbient: (cb) => ipcRenderer.on('menu:stop-ambient', () => cb()),

  // Genie Liquid Overlay
  onGeniePlay: (cb) => ipcRenderer.on('genie:play', (_e, d) => cb(d)),
  onGenieCancel: (cb) => ipcRenderer.on('genie:cancel', () => cb()),
  genieStarted: (reqId) => ipcRenderer.send('genie:started', reqId),
  genieFinished: (reqId) => ipcRenderer.send('genie:finished', reqId),

  // Settings
  setMascotVisible: (v) => ipcRenderer.invoke('settings:set-mascot-visible', v),
  setMascotScale: (s) => ipcRenderer.invoke('settings:set-mascot-scale', s),
  getLoginItem: () => ipcRenderer.invoke('settings:get-login-item'),
  setLoginItem: (on) => ipcRenderer.invoke('settings:set-login-item', on),
  pickCustomMascot: () => ipcRenderer.invoke('settings:pick-custom-mascot'),

  // Notes
  exportNoteTxt: (payload) => ipcRenderer.invoke('notes:export-txt', payload),

  // Shelf (Rak Gambar)
  shelfList: () => ipcRenderer.invoke('shelf:list'),
  shelfAddDataUrl: (dataUrl, ext) => ipcRenderer.invoke('shelf:add-data-url', { dataUrl, ext }),
  shelfAddFilePath: (srcPath) => ipcRenderer.invoke('shelf:add-file-path', srcPath),
  shelfPasteClipboard: () => ipcRenderer.invoke('shelf:paste-clipboard'),
  shelfCopyItem: (fileName) => ipcRenderer.invoke('shelf:copy-item', fileName),
  shelfRemoveItem: (fileName) => ipcRenderer.invoke('shelf:remove-item', fileName),
  shelfClear: () => ipcRenderer.invoke('shelf:clear'),
  shelfDragStart: (fileName) => ipcRenderer.send('shelf:drag-start', fileName),
  getFilePathForFile: (file) => {
    try {
      return webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : (file.path || '');
    } catch {
      return file.path || '';
    }
  },

  // System, Network, Calendar & Notification
  sampleSystem: () => ipcRenderer.invoke('system:sample'),
  fetchText: (url) => ipcRenderer.invoke('net:fetch-text', url),
  pickIcsFile: () => ipcRenderer.invoke('calendar:pick-ics'),
  notify: (title, body) => ipcRenderer.send('notify:show', { title, body })
});
