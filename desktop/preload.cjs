const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('s2pDesktop', {
  showMenu: (label, left) => ipcRenderer.send('title-menu', label, left),
  canvas: (operation, data) => operation !== 'drop' && ipcRenderer.invoke('dreamina', operation, data),
  dropped: file => ipcRenderer.invoke('dreamina', 'drop', webUtils.getPathForFile(file)),
  webDav: request => ipcRenderer.invoke('webdav', request),
})
