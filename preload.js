const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');
contextBridge.exposeInMainWorld('api', {
  open: (file) => ipcRenderer.invoke('open', file),
  save: (p) => ipcRenderer.invoke('save', p),
  pdf: () => ipcRenderer.invoke('pdf'),
  onOpen: (cb) => ipcRenderer.on('open-path', (e, f) => cb(f)),
  external: (u) => ipcRenderer.invoke('external', u),
  getZoom: () => webFrame.getZoomFactor(),
  setZoom: (z) => webFrame.setZoomFactor(z),
  pathOf: (f) => webUtils.getPathForFile(f),
});
