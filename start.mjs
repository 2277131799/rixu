import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clock, day, fail, openStore, secretaryPreferences } from './lib/core.mjs'
import { createBusiness } from './lib/business.mjs'
import { createSecretary } from './lib/secretary.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.ASSISTANT_PORT || 43771)
const address = 'http://127.0.0.1:' + port
const noWindow = process.argv.includes('--no-window')
const noBrowser = noWindow || process.argv.includes('--no-browser')
const widgetKey = randomUUID()
let widget = null
let nativeSeen = -Infinity
const store = openStore(process.env.ASSISTANT_DATA || join(root, '.data', 'workspace.json'))
const business = createBusiness(store)
const secretary = createSecretary(secretaryPreferences(store), business)
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/views.js': ['views.js', 'text/javascript; charset=utf-8'],
  '/planner.js': ['planner.js', 'text/javascript; charset=utf-8'],
  '/ui.js': ['ui.js', 'text/javascript; charset=utf-8'],
  '/mark.svg': ['mark.svg', 'image/svg+xml'],
}
const json = (response, result, status = 200) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(result))
}
async function body(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) fail('请求须使用 JSON。')
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 600000) throw Object.assign(new Error('请求内容过大。'), { status: 413 })
    chunks.push(chunk)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
    return data
  } catch { return fail('请求数据无效。') }
}
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  try {
    if (request.headers.host !== '127.0.0.1:' + port || (request.headers.origin && request.headers.origin !== address)) return json(response, { error: '仅接受本机应用请求。' }, 403)
    const url = new URL(request.url, address)
    const path = url.pathname
    const method = request.method
    if (method === 'GET' && Object.hasOwn(files, path)) {
      const [file, type] = files[path]
      const content = await readFile(join(root, 'public', file))
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
      return response.end(content)
    }
    if (method === 'GET' && path === '/api/ready') return json(response, { app: 'desk-companion', today: day(), clock: clock() })
    if (method === 'GET' && path === '/api/focus/desktop') {
      const now = Date.now()
      if (request.headers['x-desk-widget'] === widgetKey) nativeSeen = now
      return json(response, { timer: business.query('focus-timer', {}, now), native: now - nativeSeen < 3500, now })
    }
    if (method === 'GET' && path === '/api/secretary') {
      const kind = url.searchParams.get('kind') ?? 'manual'
      if (!['manual', 'morning', 'evening'].includes(kind)) fail('无效简报类型。')
      return json(response, { config: secretary.config(), report: secretary.panel(Date.now(), kind) })
    }
    if (method === 'GET' && path.startsWith('/api/business/')) {
      const period = url.searchParams.get('period') ?? undefined
      const date = url.searchParams.get('date') ?? undefined
      return json(response, business.query(path.split('/')[3], { period, date }))
    }
    if (method === 'POST' && path.startsWith('/api/')) {
      const data = await body(request)
      if (path === '/api/focus/desktop') {
        if (request.headers['x-desk-widget'] !== widgetKey) return json(response, { error: '桌面小窗尚未连接。' }, 403)
        if (!['rest', 'next', 'end'].includes(data.action) || typeof data.args?.session !== 'string') fail('无效的轮次操作。')
        return json(response, business.execute('focus', data.action, data.args))
      }
      if (path.startsWith('/api/business/')) return json(response, business.execute(path.split('/')[3], data.action, data.args))
      if (path === '/api/secretary/due') return json(response, secretary.due(data.trigger))
      if (path === '/api/secretary/config') return json(response, secretary.configure(data))
      if (path === '/api/secretary/model-connect') return json(response, await secretary.connectModel())
      if (path === '/api/secretary/model-list') return json(response, await secretary.listModels(data))
      if (path === '/api/secretary/model-test') return json(response, await secretary.testModel(data))
      if (path === '/api/secretary/command') return json(response, await secretary.command(data.text))
      if (path === '/api/secretary/quick') return json(response, secretary.quick(data.module, data.action, data.args))
      if (path === '/api/secretary/known') return json(response, secretary.acknowledge(data.date, data.kind))
    }
    return json(response, { error: '找不到此页面。' }, 404)
  } catch (error) {
    if (!error.status) console.error(error)
    return json(response, { error: error.status ? error.message : '应用暂时无法处理请求，请检查本机服务。' }, error.status ?? 500)
  }
})

function launchWindow() {
  if (noBrowser || process.platform !== 'win32') return
  const home = process.env.LOCALAPPDATA ?? ''
  const programFiles = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, home].filter(Boolean)
  const paths = programFiles.flatMap((directory) => [
    join(directory, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(directory, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ])
  const browser = paths.find(existsSync)
  const child = browser
    ? spawn(browser, ['--app=' + address], { detached: true, stdio: 'ignore', windowsHide: true })
    : spawn('explorer.exe', [address], { detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', (error) => console.error(error.message))
  child.unref()
}
function launchWidget() {
  if (noWindow || process.platform !== 'win32') return
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  widget = spawn(shell, [
    '-NoProfile', '-NonInteractive', '-STA', '-File', join(root, 'desktop', 'focus-window.ps1'),
    '-Port', String(port), '-WidgetKey', widgetKey, '-ServiceProcess', String(process.pid),
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
  widget.stderr.on('data', (chunk) => process.stderr.write(chunk))
  widget.on('error', (error) => console.error(error.message))
  widget.on('close', () => { nativeSeen = -Infinity })
}
server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE' && !noWindow) {
    try {
      const response = await fetch(address + '/api/ready', { signal: AbortSignal.timeout(2000) })
      if ((await response.json()).app === 'desk-companion') return launchWindow()
    } catch {}
  }
  console.error(error.message)
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log('Desk Companion: ' + address)
  launchWidget()
  launchWindow()
  if (secretary.config().model.autoStart) {
    void secretary.connectModel().catch((error) => console.warn('Local AI:', error.message))
  }
})
process.on('exit', () => widget?.kill())
