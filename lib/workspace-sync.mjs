import { isDeepStrictEqual } from 'node:util'
import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fail, openStore, words } from './core.mjs'

const object = (value) => value && typeof value === 'object' && !Array.isArray(value)
const missing = Symbol('missing')
const retention = 30 * 24 * 60 * 60 * 1000
const validUser = (user) => /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(user?.id ?? '') && typeof user.email === 'string'
const validTokens = (value) => typeof value?.access_token === 'string' && value.access_token.length > 0 && typeof value.refresh_token === 'string' && value.refresh_token.length > 0

function merge(base, local, remote, path = []) {
  if (isDeepStrictEqual(local, remote) || isDeepStrictEqual(base, remote)) return local
  if (isDeepStrictEqual(base, local)) return remote
  if ([base, local, remote].every(Array.isArray)) {
    if (path.join('.') === 'events') return [...new Map([...remote, ...local].map((event) => [JSON.stringify(event), event])).values()].sort((a, b) => a.at - b.at)
    if ([...base, ...local, ...remote].every((item) => object(item) && typeof item.id === 'string')) {
      const maps = [base, local, remote].map((items) => new Map(items.map((item) => [item.id, item])))
      const ids = new Set([...maps[2].keys(), ...maps[1].keys()])
      return [...ids].map((id) => merge(...maps.map((map) => map.get(id) ?? missing), [...path, id])).filter((item) => item !== missing)
    }
  }
  if ((base === missing || object(base)) && object(local) && object(remote)) {
    const common = base === missing ? {} : base
    const keys = new Set([...Object.keys(common), ...Object.keys(local), ...Object.keys(remote)])
    return Object.fromEntries([...keys].flatMap((key) => {
      const value = merge(...[common, local, remote].map((item) => Object.hasOwn(item, key) ? item[key] : missing), [...path, key])
      return value === missing ? [] : [[key, value]]
    }))
  }
  throw Object.assign(new Error('两台设备修改了同一项数据，请选择要保留的版本。冲突位置：' + path.slice(0, 3).join(' / ')), { status: 409 })
}

function cloudData(workspace) {
  const snapshot = structuredClone(workspace)
  delete snapshot.secretary.model
  delete snapshot.secretary.claims
  snapshot.goals ??= []
  return snapshot
}

function projectConfig({ url, key }) {
  let project
  try { project = new URL(url) } catch { fail('请输入 Supabase 项目地址。') }
  if (project.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(project.hostname) || project.username || project.password || project.port || project.pathname !== '/' || project.search || project.hash) fail('请输入 https://项目.supabase.co 格式的项目地址。')
  const publishableKey = words(key, '可发布密钥', 512)
  if (!/^sb_publishable_[\w-]+$/.test(publishableKey)) fail('请输入以 sb_publishable_ 开头的项目可发布密钥。')
  return { url: project.origin, key: publishableKey }
}

export function createWorkspaceSync(path, transport = fetch, sharedProject, env = {}, { vault, now = Date.now } = {}) {
  const guest = openStore(path)
  const directory = join(dirname(path), 'sync')
  const configPath = join(directory, 'connection.json')
  let config = null
  let projectError = ''
  try {
    if (existsSync(configPath)) config = projectConfig(JSON.parse(readFileSync(configPath, 'utf8')))
    else if (env.SUPABASE_URL || env.SUPABASE_PUBLISHABLE_KEY) config = projectConfig({ url: env.SUPABASE_URL, key: env.SUPABASE_PUBLISHABLE_KEY })
    else if (sharedProject && existsSync(sharedProject)) config = projectConfig(JSON.parse(readFileSync(sharedProject, 'utf8')))
  } catch { projectError = '同步项目设置无效，请重新填写。' }
  let active = guest
  let session = null
  let baseline = null
  let baselineFile = ''
  let busy = false
  let conflict = ''
  let error = ''
  let last = null
  let timer
  let expiryTimer
  let sessionSaved = false
  let localVersion = 0
  let publishedVersion = -1
  let updates = 0
  const scope = new AsyncLocalStorage()

  function save(file, value) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file + '.tmp', JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
    renameSync(file + '.tmp', file)
  }

  const state = () => ({ configured: Boolean(config), url: config?.url ?? '', email: session?.user.email ?? '', busy, conflict, error: error || projectError, last, updates, sessionSaved })
  function schedule(delay = 1800) {
    if (!session || conflict) return
    clearTimeout(timer)
    timer = setTimeout(() => { if (!busy) void operation(() => synchronize()).catch(() => {}) }, delay)
    timer.unref?.()
  }

  async function request(route, { method = 'GET', body, access, prefer } = {}) {
    let response
    try {
      response = await transport(config.url + route, {
        method, redirect: 'error', signal: AbortSignal.timeout(15000),
        headers: { apikey: config.key, ...(access ? { Authorization: 'Bearer ' + access } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(prefer ? { Prefer: prefer } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    } catch { throw Object.assign(new Error('同步服务暂时无法连接。'), { status: 503 }) }
    const result = await response.json().catch(() => null)
    if (!response.ok) {
      if (response.status === 409) throw Object.assign(new Error('同步版本已更新。'), { status: 409, race: true })
      if (route === '/rest/v1/rpc/rixu_social') {
        const message = result?.code === 'PGRST202' || response.status === 404 ? '此同步项目尚未启用好友和朋友圈。' :
          result?.code === 'P0001' ? String(result.message).slice(0, 120) : response.status === 401 ? '登录已失效，请重新登录。' : '社交服务暂时无法完成操作。'
        throw Object.assign(new Error(message), { status: response.status })
      }
      const message = result?.error_code === 'email_not_confirmed' ? '请先通过注册邮件中的链接确认邮箱。' : response.status === 401 || result?.error_code === 'invalid_credentials' ? '账号、密码或登录状态无效。' : typeof result?.msg === 'string' ? result.msg.slice(0, 180) : `同步服务返回 HTTP ${response.status}。`
      throw Object.assign(new Error(message), { status: response.status, code: result?.error_code })
    }
    return result
  }

  function attach(saved) {
    const { id } = saved.user
    const tenant = new URL(config.url).hostname
    const folder = join(directory, tenant, id)
    const account = openStore(join(folder, 'workspace.json'))
    baselineFile = join(folder, 'base.json')
    baseline = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : null
    if (!account.read().secretary.model && guest.read().secretary.model) {
      account.change((snapshot) => { snapshot.secretary.model = guest.read().secretary.model })
    }
    active = account
    session = saved
    publishedVersion = -1
    localVersion++
    conflict = ''
    last = null
    watchExpiry()
  }

  function watchExpiry() {
    clearTimeout(expiryTimer)
    if (!session) return
    const remaining = session.until - now()
    expiryTimer = setTimeout(() => {
      if (busy || session?.until > now()) watchExpiry()
      else void operation(() => endSession(), false).catch(() => {})
    }, Math.min(2 ** 31 - 1, Math.max(busy ? 1000 : 1, remaining)))
    expiryTimer.unref?.()
  }

  function tokens(auth) {
    if (!validTokens(auth)) fail('账号服务没有返回有效的会话。')
    const duration = Number(auth.expires_in)
    return {
      access_token: auth.access_token, refresh_token: auth.refresh_token,
      expiry: now() + (Number.isFinite(duration) && duration > 0 ? duration : 3600) * 1000,
    }
  }

  async function persistSession() {
    if (!vault) return
    try { await vault.save(session); sessionSaved = true }
    catch { sessionSaved = false }
  }

  async function endSession() {
    clearTimeout(timer)
    clearTimeout(expiryTimer)
    session = null
    sessionSaved = false
    active = guest
    baseline = null
    conflict = ''
    error = ''
    last = null
    await vault?.clear()
  }

  function applyCloud(snapshot) {
    const local = active.read()
    const merged = { ...local, ...snapshot, secretary: { ...local.secretary, ...snapshot.secretary } }
    if (!isDeepStrictEqual(local, merged)) { active.replace(merged); updates++ }
  }

  async function synchronize(choice) {
    if (!session) fail('请先登录。')
    if (session.until <= now()) { await endSession(); fail('登录已满 30 天，请重新登录。') }
    if (conflict && !choice) return state()
    if (session.expiry - now() < 60000) {
      try {
        const refreshed = await request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } })
        Object.assign(session, tokens(refreshed))
        await persistSession()
      } catch (failure) {
        if ([400, 401, 403].includes(failure.status) && failure.code !== 'request_timeout') {
          await endSession()
          fail('登录已失效，请重新登录。')
        }
        throw failure
      }
    }
    const access = session.access_token
    const target = '/rest/v1/rixu_workspace?owner=eq.' + session.user.id
    for (let attempt = 0; attempt < 4; attempt++) {
      const [received] = await request(target + '&select=revision,snapshot', { access })
      const version = localVersion
      const local = cloudData(active.read())
      if (received && (!object(received.snapshot) || !object(received.snapshot.secretary) || !Array.isArray(received.snapshot.tasks))) fail('云端工作区格式无效。')
      const remote = received && { ...received, snapshot: cloudData(received.snapshot) }
      let combined = local
      if (remote) {
        try {
          if (choice === 'cloud') combined = remote.snapshot
          else if (choice !== 'local') combined = merge(baseline ?? cloudData(openStore(join(directory, 'absent.json')).read()), local, remote.snapshot)
        } catch (err) { conflict = err.message; throw err }
      }
      try {
        if (!remote) await request('/rest/v1/rixu_workspace', { method: 'POST', access, body: { owner: session.user.id, revision: 1, snapshot: combined } })
        else if (!isDeepStrictEqual(combined, remote.snapshot)) {
          const result = await request(target + '&revision=eq.' + remote.revision, { method: 'PATCH', access, prefer: 'return=representation', body: { revision: remote.revision + 1, snapshot: combined } })
          if (!result?.length) continue
        }
      } catch (err) { if (err.race) continue; throw err }
      // A request can complete after another local edit. Merge that edit before publishing locally.
      const latest = cloudData(active.read())
      let working = combined
      if (localVersion !== version) {
        try { working = merge(local, latest, combined) }
        catch (err) { conflict = err.message; throw err }
      }
      applyCloud(working)
      save(baselineFile, combined)
      baseline = combined
      publishedVersion = isDeepStrictEqual(working, combined) ? localVersion : -1
      last = Date.now()
      conflict = ''
      return state()
    }
    throw Object.assign(new Error('同步版本正在变化，稍后重试。'), { status: 409 })
  }

  async function operation(callback, follow = true) {
    if (busy) return state()
    busy = true
    error = ''
    try { return await callback() }
    catch (err) { error = err.message; throw err }
    finally { busy = false; if (follow) schedule(publishedVersion === localVersion && !error ? 12000 : 3000) }
  }

  return {
    async restore() {
      if (!config || !vault || session) return
      let saved
      try { saved = await vault.read() } catch { return }
      if (!saved) return
      if (saved.project !== config.url || !validUser(saved.user) || !validTokens(saved) || !Number.isFinite(saved.expiry) ||
          !Number.isFinite(saved.until) || saved.until <= now() || saved.until > now() + retention) {
        await vault.clear()
        return
      }
      attach(saved)
      sessionSaved = true
      schedule(100)
    },
    async social(action, payload) {
      if (!session || session.until <= now()) fail('请先用邮箱登录。')
      const current = session
      if (current.expiry - now() < 60000 && !busy) await operation(() => synchronize())
      if (session !== current) fail('账号已切换，请重试。')
      return request('/rest/v1/rpc/rixu_social', { method: 'POST', access: current.access_token, body: { action, payload } })
    },
    withWorkspace(callback) { return scope.run(active, callback) },
    store: {
      read: (...args) => (scope.getStore() ?? active).read(...args),
      change(callback) {
        if (scope.getStore() && active !== scope.getStore()) throw Object.assign(new Error('工作区已经切换，请在当前账号中重试。'), { status: 409 })
        const result = active.change(callback)
        localVersion++
        schedule()
        return result
      },
    },
    state,
    async action(data) {
      if (busy) fail('同步正在进行，请稍后再试。')
      if (data.action === 'configure') {
        if (session) fail('请退出账号后再修改项目。')
        const next = projectConfig(data)
        save(configPath, next)
        config = next
        projectError = ''
        error = ''
        return state()
      }
      if (!config) fail('请先配置同步项目。')
      if (data.action === 'login' || data.action === 'register') {
        if (session) fail('请先退出当前账号。')
        const email = words(data.email, '邮箱', 254).toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('邮箱格式无效。')
        const password = data.password
        if (typeof password !== 'string' || password.length < 8 || password.length > 128) fail('请输入 8 至 128 位密码。')
        return operation(async () => {
          const auth = await request(data.action === 'login' ? '/auth/v1/token?grant_type=password' : '/auth/v1/signup', { method: 'POST', body: { email, password } })
          if (!auth?.access_token && data.action === 'register') return { ...state(), message: '请检查注册邮箱。确认后即可登录。' }
          const user = { id: auth?.user?.id, email: auth?.user?.email ?? email }
          if (!validUser(user)) fail('账号服务没有返回有效的会话。')
          attach({ ...tokens(auth), user, project: config.url, until: now() + retention })
          await persistSession()
          try { await synchronize() } catch (err) { error = err.message }
          return { ...state(), busy: false }
        })
      }
      if (data.action === 'logout') {
        if (!session) return state()
        return operation(async () => {
          await endSession()
          return { ...state(), busy: false }
        }, false)
      }
      if (data.action === 'sync') return operation(async () => { await synchronize(); return { ...state(), busy: false } })
      if (data.action === 'resolve' && ['local', 'cloud'].includes(data.choice) && conflict) return operation(async () => { await synchronize(data.choice); return { ...state(), busy: false } })
      if (data.action === 'migrate' && session) {
        return operation(async () => {
          if (!baseline) await synchronize()
          const local = cloudData(guest.read())
          const account = cloudData(active.read())
          const blank = cloudData(openStore(join(directory, 'absent.json')).read())
          try { applyCloud(merge(blank, account, local)) }
          catch (err) { throw Object.assign(new Error('本地旧工作区与账号中的同一字段有冲突。已有数据均已保留。'), { status: 409 }) }
          localVersion++
          await synchronize()
          return { ...state(), busy: false }
        })
      }
      return fail('无法识别账号操作。')
    },
  }
}
