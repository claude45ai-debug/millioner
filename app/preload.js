const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  playerMode: () => ipcRenderer.send('player-mode'),
  flash: () => ipcRenderer.send('flash'),
  onUpdate: fn => ipcRenderer.on('update', (_e, text) => fn(text)),
  onGuard: fn => ipcRenderer.on('guard', (_e, data) => fn(data))
});
