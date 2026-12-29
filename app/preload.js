const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  playerMode: () => ipcRenderer.send('player-mode'),
  flash: () => ipcRenderer.send('flash'),
  onGuard: fn => ipcRenderer.on('guard', (_e, data) => fn(data))
});
