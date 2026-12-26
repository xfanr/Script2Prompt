const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('s2pDesktop', {
  canvas: (operation, data) => operation !== 'drop' && ipcRenderer.invoke('dreamina', operation, data),
  dropped: file => ipcRenderer.invoke('dreamina', 'drop', webUtils.getPathForFile(file)),
  webDav: request => ipcRenderer.invoke('webdav', request),
})
