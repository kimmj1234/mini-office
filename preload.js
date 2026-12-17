const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');
contextBridge.exposeInMainWorld('api', {
  open: (file) => ipcRenderer.invoke('open', file),
  save: (p) => ipcRenderer.invoke('save', p),
  pdf: () => ipcRenderer.invoke('pdf'),
  onOpen: (cb) => ipcRenderer.on('open-path', (e, f) => cb(f)),
  external: (u) => ipcRenderer.invoke('external', u),
  getZoom: () => webFrame.getZoomFactor(),
  setZoom: (z) => webFrame.setZoomFactor(z),
  onUpdate: (cb) => ipcRenderer.on('update', (e, d) => cb(d)),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  ask: (o) => ipcRenderer.invoke('ask', o),
  recoveryList: () => ipcRenderer.invoke('recovery:list'),
  recoveryOpen: (k) => ipcRenderer.invoke('recovery:open', k),
  recoveryDiscard: (k) => ipcRenderer.invoke('recovery:discard', k),
  pathOf: (f) => webUtils.getPathForFile(f),
});
