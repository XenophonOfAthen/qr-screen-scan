const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qr', {
  scan: () => ipcRenderer.invoke('scan'),
  open: (text) => ipcRenderer.invoke('open', text),
  copy: (text) => ipcRenderer.invoke('copy', text),
  hide: () => ipcRenderer.invoke('hide'),
  getTheme: () => ipcRenderer.invoke('get-theme'),
  toggleTheme: () => ipcRenderer.invoke('toggle-theme'),
  onTheme: (cb) => ipcRenderer.on('theme', (_e, t) => cb(t)),
  onResult: (cb) => ipcRenderer.on('scan-result', (_e, res) => cb(res)),
});
