import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { clock, day, fail, secretaryPreferences } from './lib/core.mjs'
import { createBusiness } from './lib/business.mjs'
import { createSecretary } from './lib/secretary.mjs'
import { createWorkspaceSync } from './lib/workspace-sync.mjs'
import { previewStatement } from './lib/statement.mjs'
import { createSecretarySpeech } from './lib/secretary-speech.mjs'
import { openDeviceVault } from './lib/device-vault.mjs'
import { cloudAddress, createCloudModel } from './lib/cloud-model.mjs'
import { createBailianSpeech, maxRecording, speechType } from './lib/bailian-speech.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const envFile = join(root, '.env.local')
if (existsSync(envFile)) loadEnvFile(envFile)
const android = process.env.RIXU_ANDROID === '1'
const mobileToken = process.env.RIXU_ANDROID_TOKEN
if (android && !/^[a-f0-9]{64}$/.test(mobileToken ?? '')) throw new Error('Android 本地服务初始化失败。')
const prefix = android ? '/' + mobileToken : ''
delete process.env.RIXU_ANDROID_TOKEN
let port = Number(process.env.ASSISTANT_PORT || 43771)
let address = 'http://127.0.0.1:' + port
const noWindow = process.argv.includes('--no-window')
const noBrowser = noWindow || process.argv.includes('--no-browser')
const widgetKey = randomUUID()
let widget = null
let nativeSeen = -Infinity
const workspaceFile = process.env.ASSISTANT_DATA || join(root, '.data', 'workspace.json')
const vault = await openDeviceVault(join(dirname(workspaceFile), 'sync'), process.env.RIXU_DEVICE_KEY)
delete process.env.RIXU_DEVICE_KEY
const sync = createWorkspaceSync(workspaceFile, fetch, process.env.RIXU_SYNC_PROJECT ?? join(root, 'supabase', 'project.json'), process.env, { vault: vault?.('session') })
await sync.restore().catch(() => {})
const store = sync.store
const business = createBusiness(store)
const preferences = secretaryPreferences(store)
const cloud = await createCloudModel(vault?.('model-api'), fetch, { desktop: !android })
const modelTransport = (url, options) => new URL(url).origin === cloudAddress ? cloud.request(url, options) : fetch(url, options)
const localSecretary = createSecretary(preferences, business)
const secretary = createSecretary({ ...preferences, read: () => {
  const config = preferences.read()
  return android || cloud.status().configured ? { ...config, model: cloud.model() } : config
} }, business, modelTransport, { connect: (model) => model.address === cloudAddress ? cloud.connect() : localSecretary.connectModel() })
const bailianSpeech = await createBailianSpeech(vault?.('bailian-speech'), cloud.bailianKey)
const offlineSpeech = createSecretarySpeech([process.env.RIXU_VOICE_PACKS, join(root, 'voice-packs'), join(dirname(workspaceFile), 'voice-packs')].filter(Boolean))
const speech = android ? bailianSpeech : offlineSpeech
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/modules.js': ['modules.js', 'text/javascript; charset=utf-8'],
  '/modules.css': ['modules.css', 'text/css; charset=utf-8'],
  '/views.js': ['views.js', 'text/javascript; charset=utf-8'],
  '/dictation.js': ['dictation.js', 'text/javascript; charset=utf-8'],
  '/planner.js': ['planner.js', 'text/javascript; charset=utf-8'],
  '/ui.js': ['ui.js', 'text/javascript; charset=utf-8'],
  '/journal.js': ['journal.js', 'text/javascript; charset=utf-8'],
  '/journal.css': ['journal.css', 'text/css; charset=utf-8'],
  '/secretary-portrait.png': ['secretary-portrait.png', 'image/png'],
  '/pet.js': ['pet.js', 'text/javascript; charset=utf-8'],
  '/pet.html': ['pet.html', 'text/html; charset=utf-8'],
  '/food-atlas.png': ['food-atlas.png', 'image/png'],
  '/mark.svg': ['mark.svg', 'image/svg+xml'],
}
const json = (response, result, status = 200) => {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  response.end(JSON.stringify(result))
}
async function readBody(request, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw Object.assign(new Error('请求内容过大。'), { status: 413 })
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}
async function body(request, limit = 600000) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) fail('请求须使用 JSON。')
  const bytes = await readBody(request, limit)
  try {
    const data = JSON.parse(bytes.toString('utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error()
    return data
  } catch { return fail('请求数据无效。') }
}
const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  try {
    if (request.headers.host !== '127.0.0.1:' + port || (request.headers.origin && request.headers.origin !== address)) return json(response, { error: '仅接受本机应用请求。' }, 403)
    const url = new URL(request.url, address)
    if (!url.pathname.startsWith(prefix + '/')) return json(response, { error: '找不到此页面。' }, 404)
    const path = url.pathname.slice(prefix.length)
    const method = request.method
    if (method === 'GET' && Object.hasOwn(files, path)) {
      const [file, type] = files[path]
      const bytes = await readFile(join(root, 'public', file))
      const content = android && path === '/' ? bytes.toString('utf8').replace('<html lang="zh-CN">', '<html lang="zh-CN" data-platform="android">') : bytes
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
      return response.end(content)
    }
    if (method === 'GET' && path === '/api/ready') return json(response, { app: 'desk-companion', today: day(), clock: clock() })
    if (method === 'GET' && path === '/api/workspace') return json(response, sync.state())
    if (method === 'GET' && path === '/api/focus/desktop') {
      const now = Date.now()
      if (request.headers['x-desk-widget'] === widgetKey) nativeSeen = now
      return json(response, { timer: business.query('focus-timer', {}, now), native: now - nativeSeen < 3500, now })
    }
    if (method === 'GET' && path === '/api/secretary') {
      const kind = url.searchParams.get('kind') ?? 'manual'
      if (!['manual', 'morning', 'evening'].includes(kind)) fail('无效简报类型。')
      return json(response, { config: { ...secretary.config(), voiceAvailable: speech.available, voiceService: bailianSpeech.status(), cloud: cloud.status(), android, localModel: localSecretary.config().model }, report: secretary.panel(Date.now(), kind) })
    }
    if (method === 'GET' && path.startsWith('/api/business/')) {
      const period = url.searchParams.get('period') ?? undefined
      const date = url.searchParams.get('date') ?? undefined
      return json(response, business.query(path.split('/')[3], { period, date }))
    }
    if (method === 'POST' && path.startsWith('/api/')) {
      if (path === '/api/secretary/transcribe') {
        if (!secretary.config().enabled) fail('请先开启秘书模式。')
        const cancellation = new AbortController()
        response.once('close', () => { if (!response.writableFinished) cancellation.abort() })
        const recording = await readBody(request, maxRecording)
        try {
          const text = await bailianSpeech.transcribe(recording, request.headers['content-type']?.split(';')[0], cancellation.signal)
          if (!cancellation.signal.aborted) return json(response, { text })
        } catch (error) { if (!cancellation.signal.aborted) throw error }
        return
      }
      const data = await body(request, path === '/api/ledger/statement' ? 5700000 : 600000)
      if (path === '/api/workspace') return json(response, await sync.action(data))
      if (path === '/api/social') return json(response, await sync.social(data.action, data.payload ?? {}))
      if (path === '/api/ledger/statement') return json(response, await previewStatement(data, business.query('ledger').categories, (android ? secretary : localSecretary).config().model, android ? modelTransport : fetch))
      if (path === '/api/secretary/cloud-model') return json(response, await cloud.configure(data))
      if (path === '/api/secretary/voice-service') return json(response, await bailianSpeech.configure(data))
      if (path === '/api/secretary/greeting' || path === '/api/secretary/speech') {
        const cancellation = new AbortController()
        response.once('close', () => { if (!response.writableFinished) cancellation.abort() })
        try {
          if (!secretary.config().enabled) fail('请先开启秘书模式。')
          if (path === '/api/secretary/greeting') {
            const result = await sync.withWorkspace(() => secretary.greeting(Date.now(), cancellation.signal))
            if (!cancellation.signal.aborted) return json(response, result)
            return
          }
          if (!secretary.config().voice) fail('秘书语音已关闭。')
          const wav = await speech.speak(data.text, cancellation.signal)
          if (cancellation.signal.aborted) return
          response.writeHead(200, { 'Content-Type': speechType(wav), 'Content-Length': wav.length, 'Cache-Control': 'no-store' })
          return response.end(wav)
        } catch (error) { if (!cancellation.signal.aborted) throw error; return }
      }
      if (path === '/api/focus/desktop') {
        if (request.headers['x-desk-widget'] !== widgetKey) return json(response, { error: '桌面小窗尚未连接。' }, 403)
        if (!['rest', 'next', 'end'].includes(data.action) || typeof data.args?.session !== 'string') fail('无效的轮次操作。')
        return json(response, business.execute('focus', data.action, data.args))
      }
      if (path.startsWith('/api/business/')) return json(response, business.execute(path.split('/')[3], data.action, data.args))
      if (path === '/api/secretary/due') return json(response, secretary.due(data.trigger))
      if (path === '/api/secretary/config') return json(response, secretary.configure(android ? { ...data, model: undefined } : data))
      if (path === '/api/secretary/model-connect') return json(response, await secretary.connectModel())
      if (path === '/api/secretary/model-list' && !android) return json(response, await localSecretary.listModels(data))
      if (path === '/api/secretary/model-test' && !android) return json(response, await localSecretary.testModel(data))
      if (path === '/api/secretary/command') return json(response, await sync.withWorkspace(() => secretary.command(data.text)))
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
server.listen(port, '127.0.0.1', async () => {
  port = server.address().port
  address = 'http://127.0.0.1:' + port
  if (android && process.env.RIXU_ANDROID_READY) {
    await writeFile(process.env.RIXU_ANDROID_READY, String(port), { mode: 0o600 })
    return
  }
  console.log('Desk Companion: ' + address)
  launchWidget()
  launchWindow()
  if (secretary.config().model.autoStart) {
    void secretary.connectModel().catch((error) => console.warn('Local AI:', error.message))
  }
})
process.on('exit', () => widget?.kill())
