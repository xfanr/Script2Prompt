const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol } = require('electron')
const { autoUpdater } = require('electron-updater')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const dreamina = require('./dreamina.cjs')

app.on('will-quit',dreamina.stopWaiting)
const home = 's2p://workbench/'
const root = path.join(__dirname, '../dist')
protocol.registerSchemesAsPrivileged([{
  scheme: 's2p', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}])

// Serve the same production build as Nginx, with a stable origin across upgrades.
function serveApp(request) {
  const url = new URL(request.url)
  if (url.host === 'workbench' && url.pathname.startsWith('/media/')) return dreamina.media(url.pathname.slice(7), request.headers.get('range'))
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname))
  if (url.host !== 'workbench' || !file.startsWith(root + path.sep)) return new Response(null, { status: 403 })
  return net.fetch(pathToFileURL(file).href)
}

async function webDav(event, { url, method, headers, body }) {
  const target = new URL(url)
  if (event.senderFrame.url !== home || !['https:', 'http:'].includes(target.protocol)
      || !['GET', 'PUT', 'DELETE', 'MKCOL', 'PROPFIND'].includes(method)) throw Error('无效的 WebDAV 请求')
  const allowed = ['authorization', 'depth', 'content-type', 'if-match', 'if-none-match']
  const response = await fetch(target, {
    method, body, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: Object.fromEntries(Object.entries(headers).filter(([key]) => allowed.includes(key))),
  })
  return { status: response.status, etag: response.headers.get('etag'), text: await response.text() }
}

async function checkUpdates(manual) {
  try {
    const result = await autoUpdater.checkForUpdates()
    if (manual) void dialog.showMessageBox({
      message: result?.isUpdateAvailable ? '正在下载新版本，下载完成后将在退出时安装。' : '当前已是最新版本',
      detail: '当前版本 ' + app.getVersion(),
    })
    await result?.downloadPromise
  } catch (error) {
    if (manual) dialog.showErrorBox('更新未完成', '请检查网络和 GitHub Releases 中的 Windows 发布文件。')
  }
}

async function start() {
  await dreamina.setup(home)
  protocol.handle('s2p', serveApp)
  ipcMain.handle('webdav', webDav)
  const titleHeight = 36
  const win = new BrowserWindow({
    title: '短剧工作台', icon: path.join(__dirname, 'icon.ico'),
    width: 1600, height: 960, show: false,
    frame: false,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  ipcMain.on('workbench-ready', event => {
    if (event.senderFrame.url !== home) return
    if (!win.isVisible()) { win.maximize(); win.show() }
    win.webContents.send('maximized',win.isMaximized())
  })
  win.on('maximize',()=>win.webContents.send('maximized',true))
  win.on('unmaximize',()=>win.webContents.send('maximized',false))
  ipcMain.on('window-action',(event,action)=>{
    if (event.senderFrame.url !== home) return
    if (action==='minimize') win.minimize()
    if (action==='toggle') win.isMaximized() ? win.unmaximize() : win.maximize()
    if (action==='close') win.close()
  })
  const menu = Menu.buildFromTemplate([
    { label: '工作台', submenu: [
      { label: '迁移数据', click: () => dialog.showMessageBox(win, {
        message: '从网页版迁移项目',
        detail: '在网页版的 WebDAV 设置中导出单文件，再到桌面版项目页的 WebDAV 设置中导入。也可填写完整的 WebDAV 地址并从云端下载。两端本地数据独立保存。',
      }) },
      { label: '检查更新', enabled: app.isPackaged, click: () => checkUpdates(true) },
      { label: '退出', role: 'quit' },
    ] },
    { label: '视图', submenu: [
      { label: '放大', role: 'zoomIn' }, { label: '缩小', role: 'zoomOut' },
      { label: '实际大小', role: 'resetZoom' }, { label: '全屏', role: 'togglefullscreen' },
    ] },
  ])
  Menu.setApplicationMenu(menu)
  win.setMenuBarVisibility(false)
  ipcMain.on('title-menu', (event, label, left) => {
    if (event.senderFrame.url !== home || !Number.isFinite(left)) return
    menu.items.find(item => item.label === label)?.submenu.popup({
      window: win, x: Math.round(left * win.webContents.getZoomFactor()), y: titleHeight,
    })
  })
  win.loadURL(home)
  if (app.isPackaged) {
    autoUpdater.on('error', error => console.error(error.message))
    autoUpdater.on('update-downloaded', info => dialog.showMessageBox(win, {
      message: '已下载新版本 ' + info.version, detail: '正常退出工作台后将自动安装。',
    }))
    void checkUpdates(false)
  }
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app.whenReady().then(start)
  app.on('window-all-closed', () => app.quit())
} else app.quit()
