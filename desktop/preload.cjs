const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('rixuDesktop', {
  onSecretary: (callback) => ipcRenderer.on('rixu:open-secretary', () => callback()),
  setVisible: (enabled) => ipcRenderer.send('rixu:pet-visible', enabled),
  pet: (action) => ipcRenderer.send('rixu:pet', action),
  onMode: (callback) => ipcRenderer.on('rixu:pet-mode', (_event, mode) => callback(mode)),
  dictate: () => ipcRenderer.invoke('rixu:dictate'),
})
