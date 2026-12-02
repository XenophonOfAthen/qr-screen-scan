const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('qr', {
  scan: () => ipcRenderer.invoke('scan'),
  open: (text) => ipcRenderer.invoke('open', text),
  copy: (text) => ipcRenderer.invoke('copy', text),
  onResult: (cb) => ipcRenderer.on('scan-result', (_e, res) => cb(res)),
});
