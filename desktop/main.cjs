const { app, BrowserWindow, Menu, ipcMain, screen } = require('electron')
const { execFile, spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { dirname, join } = require('node:path')
const { existsSync } = require('node:fs')
const { petSize, fitPet, dockPet, dragOffset } = require('./pet-placement.cjs')

app.setName('日序')
app.setAppUserModelId('com.rixu.desktop')

let main, pet, service, origin, drag, closing = false, petEnabled = true
let workspacePath

function startService() {
  const bundled = join(app.getAppPath(), 'start.mjs')
  const olderWorkspace = join(app.getAppPath(), '.data', 'workspace.json')
  workspacePath = process.env.ASSISTANT_DATA || (!app.isPackaged && existsSync(olderWorkspace) ? olderWorkspace : join(app.getPath('userData'), 'workspace.json'))
  service = spawn(process.execPath, [bundled, '--no-browser'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ASSISTANT_PORT: '0', ASSISTANT_DATA: workspacePath,
      RIXU_VOICE_PACKS: process.env.RIXU_VOICE_PACKS || join(app.isPackaged ? dirname(process.execPath) : app.getAppPath(), 'voice-packs') },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  })
  service.stderr.on('data', (data) => process.stderr.write(data))
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('本地服务启动超时。')), 15000)
    const lines = createInterface({ input: service.stdout })
    lines.on('line', (line) => {
      const match = /^Desk Companion: (http:\/\/127\.0\.0\.1:\d+)$/.exec(line)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
    service.once('error', (error) => { clearTimeout(timeout); reject(error) })
    service.once('exit', (code) => { clearTimeout(timeout); reject(new Error('本地服务已退出，状态 ' + code)) })
  })
}

function createWindow(options, pathname) {
  const window = new BrowserWindow({
    ...options,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, autoplayPolicy: 'no-user-gesture-required', preload: join(__dirname, 'preload.cjs') },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const allowed = origin + pathname
  const restrict = (event, url) => { if (url !== allowed) event.preventDefault() }
  window.webContents.on('will-navigate', restrict)
  window.webContents.on('will-redirect', restrict)
  window.once('ready-to-show', () => {
    if (pathname === '/') window.show()
    else if (petEnabled) window.showInactive()
  })
  void window.loadURL(allowed)
  return window
}

function showMain(secretary = false) {
  if (!main || main.isDestroyed()) return
  if (main.isMinimized()) main.restore()
  main.show()
  main.focus()
  if (secretary) main.webContents.send('rixu:open-secretary')
}

function movePet(point = screen.getCursorScreenPoint()) {
  const area = screen.getDisplayNearestPoint(point).workArea
  const bounds = fitPet({ ...petSize, x: point.x - drag.offset.x, y: point.y - drag.offset.y }, area)
  const last = drag.bounds
  if (!last || last.x !== bounds.x || last.y !== bounds.y || last.width !== bounds.width || last.height !== bounds.height) {
    pet.setBounds(bounds)
    drag.bounds = bounds
  }
}

function from(event, window, pathname) {
  return window && !window.isDestroyed() && event.sender === window.webContents && event.senderFrame?.url === origin + pathname
}

ipcMain.on('rixu:pet', (event, action) => {
  if (!from(event, pet, '/pet.html')) return
  if (action === 'open') return showMain(true)
  if (action === 'menu') return Menu.buildFromTemplate([
    { label: '打开日序', click: () => showMain() }, { label: '打开秘书', click: () => showMain(true) },
    { type: 'separator' }, { label: '退出日序', click: () => app.quit() },
  ]).popup({ window: pet })
  if (action === 'drag-start' && !drag) {
    const point = screen.getCursorScreenPoint()
    drag = { offset: dragOffset(point, pet.getBounds()) }
    movePet(point)
    drag.interval = setInterval(movePet, 16)
    pet.webContents.send('rixu:pet-mode', 'drag')
  }
  if (action === 'drag-end' && drag) {
    clearInterval(drag.interval)
    const point = screen.getCursorScreenPoint()
    movePet(point)
    drag = null
    const dock = dockPet(pet.getBounds(), screen.getDisplayNearestPoint(point).workArea, point)
    if (dock) pet.setBounds(dock.bounds)
    pet.webContents.send('rixu:pet-mode', dock?.edge ?? 'idle')
  }
})

ipcMain.on('rixu:pet-visible', (event, enabled) => {
  if (!from(event, main, '/') || typeof enabled !== 'boolean' || !pet) return
  petEnabled = enabled
  if (enabled && !pet.isVisible()) pet.showInactive()
  if (!enabled) pet.hide()
})

ipcMain.handle('rixu:dictate', async (event) => {
  if (!from(event, main, '/') || !main.isFocused() || process.platform !== 'win32') return false
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return new Promise((resolve) => {
    execFile(shell, ['-NoProfile', '-NonInteractive', '-File', join(__dirname, 'voice-typing.ps1'), String(process.pid)],
      { windowsHide: true, timeout: 10000 }, (error) => resolve(!error))
  })
})

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => showMain())
  app.whenReady().then(async () => {
    origin = await startService()
    const display = screen.getPrimaryDisplay().workArea
    main = createWindow({ width: 1260, height: 850, minWidth: 750, minHeight: 550, show: false, autoHideMenuBar: true, backgroundColor: '#eef6fd' }, '/')
    const session = main.webContents.session
    session.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
      contents === main.webContents && requestingOrigin === origin && permission === 'media' && details.mediaType === 'audio')
    session.setPermissionRequestHandler((contents, permission, callback, details) => callback(
      contents === main.webContents && details.requestingUrl === origin + '/' && details.isMainFrame && permission === 'media' &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'))
    const petBounds = fitPet({ ...petSize, x: display.x + display.width - petSize.width - 40, y: display.y + display.height - petSize.height - 40 }, display)
    pet = createWindow({ ...petBounds, frame: false, show: false, resizable: false, movable: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, hasShadow: false }, '/pet.html')
    main.on('close', (event) => {
      if (!closing && pet?.isVisible()) { event.preventDefault(); main.hide() }
    })
    main.on('closed', () => { if (!closing) app.quit() })
  }).catch((error) => {
    require('electron').dialog.showErrorBox('日序启动失败', error.message)
    app.quit()
  })
  app.on('activate', () => showMain())
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => { closing = true; if (drag) clearInterval(drag.interval); service?.kill() })
}
