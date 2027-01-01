const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('s2pDesktop', {
  ready: () => ipcRenderer.send('workbench-ready'),
  windowAction: action => ipcRenderer.send('window-action',action),
  onMaximized: callback => {
    const handler = (_, value) => callback(value)
    ipcRenderer.on('maximized',handler)
    return () => ipcRenderer.off('maximized',handler)
  },
  showMenu: (label, left) => ipcRenderer.send('title-menu', label, left),
  canvas: (operation, data) => operation !== 'drop' && ipcRenderer.invoke('dreamina', operation, data),
  dropped: file => ipcRenderer.invoke('dreamina', 'drop', webUtils.getPathForFile(file)),
  webDav: request => ipcRenderer.invoke('webdav', request),
})
