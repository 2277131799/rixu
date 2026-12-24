import { badge, button, esc, field, form, go, ico, names, numeric, quadrants, shift } from './ui.js'
import { chat, comment, compose, friendSpace, goalEditor, goalNode, preparePhoto, readGoal, searchFriend } from './modules.js'
import { focusChoices, views } from './views.js'
import { createDictation, nativePlayback } from './dictation.js'
import { catalogEditor, catalogItemEditor, catalogList, healthEditor, healthPage, ledgerEditor, ledgerPage, quantityEditor, statementPreview, updateEnergy } from './journal.js'

const $ = (selector) => document.querySelector(selector)
const page = $('#content')
const editor = $('#editor')
const dialog = $('#report')
const completion = $('#completion')
const focusFinish = $('#focus-finish')
const focusFloat = $('#focus-float')
const isAndroid = document.documentElement.dataset.platform === 'android'
const state = {
  view: 'home', today: '', data: null, config: null, focusPeriod: 'day', sleepPeriod: 'week', offset: 0,
  plannerPeriod: 'week', plannerDate: '',
  ledgerTab: 'ledger', ledgerPeriod: 'day', ledgerLines: ['income', 'expense', 'net'], ledgerDate: '', healthDate: '',
  mode: localStorage.getItem('desk-task-mode') === 'list' ? 'list' : 'cards', category: '*', taskStatus: 'open', noteType: '*',
}
let version = 0
let toastTimer
let report = null
let reports = []
let commandDraft = ''
let manual = null
let running = false
let opening = true
let focusCurrent = null
let focusKey = ''
let focusPolling = false
let secretaryState = 'idle'
let suppressClickUntil = 0
let commandSequence = 0
let modelConnection = { key: '', status: 'checking', message: '' }
let catalog = null
let statement = null
let greeting
let greetingKey = ''
let panelVisit = 0
let conversationText = ''
let workspaceReady = false
let workspaceVersion = 0
let startupLogin = false
let currentAccount = ''
let lastCloudUpdate = null
let dictationStatus = { mode: 'idle', message: '' }
const dictation = createDictation({
  state(mode, message) { dictationStatus = { mode, message }; paintDictation() },
  result(text) {
    const input = $('#secretary-command')
    if (!dialog.open || !input) return
    const earlier = input.value.trimEnd()
    input.value = (earlier ? earlier + '，' + text : text).slice(0, input.maxLength)
    if (!isAndroid) input.focus()
  },
})

function paintDictation() {
  const button = dialog.querySelector('[data-action="dictate"]')
  if (!button) return
  const { mode, message } = dictationStatus
  button.querySelector('span').textContent = mode === 'listening' ? '结束录音' : '语音识别'
  button.disabled = mode === 'starting' || mode === 'processing'
  button.setAttribute('aria-pressed', String(mode === 'listening'))
  $('#dictation-status').textContent = message
}

function paintJournal() {
  page.innerHTML = state.view === 'finance' ? ledgerPage(state.data.ledger, state.data, state, views.finance) : healthPage(state.data)
}

function paintCatalog() {
  editorView(...catalogEditor(state.data, catalog))
}

function displayWorkspace(info) {
  currentAccount = info.email
  lastCloudUpdate = info.updates
  $('#workspace-label').textContent = info.email ? '已登录' + (info.conflict ? ' · 需处理冲突' : '') : '本地工作台'
  $('[data-action="workspace"]').textContent = info.email ? '账号与同步' : '邮箱登录'
}

function showWorkspace(info) {
  displayWorkspace(info)
  const controls = (label, command) => button(label, 'workspace-action', `data-command="${command}"`, 'compact')
  const status = info.conflict || info.error || info.message || (info.last ? '最近同步 ' + new Date(info.last).toLocaleString('zh-CN') : '')
  const messages = `<p class="muted" role="status">${esc(status)}</p>`
  const config = `<details ${info.configured ? '' : 'open'}><summary>连接同步项目</summary><form class="form" data-form="workspace" data-command="configure"><div class="fields">${field('url', 'Supabase 项目地址', info.url, { type: 'url' })}${field('key', '项目可发布密钥', '', { attrs: 'autocomplete="off" placeholder="sb_publishable_…"' })}</div><p class="form-error" role="status"></p><button class="button primary" type="submit">保存项目</button></form></details>`
  const auth = `<form class="form" data-form="workspace" data-command="login"><div class="fields">${field('email', '邮箱', '', { type: 'email', attrs: 'autocomplete="username"' })}${field('password', '密码', '', { type: 'password', attrs: 'autocomplete="current-password" minlength="8" maxlength="128"' })}</div><p class="form-error" role="status"></p><div class="sync-controls"><button class="button primary" type="submit" value="login">登录</button><button class="button" type="submit" value="register">创建账号</button></div></form>`
  const signedIn = `<p>${esc(info.email)}</p><p class="muted">${info.sessionSaved ? '本设备的登录状态保留 30 天。' : '当前设备无法保存登录，下次打开需重新登录。'}</p>${messages}<div class="sync-controls">${controls('立即同步', 'sync')}${controls('导入本机旧工作区', 'migrate')}${controls('退出账号', 'logout')}${info.conflict ? controls('保留本机版本', 'local') + controls('使用云端版本', 'cloud') : ''}</div>`
  editorView(info.email ? '账号与同步' : '邮箱登录', `<div id="workspace-panel">${info.email ? signedIn : messages + (info.configured ? auth : '<p>连接同一个同步项目后，即可在不同设备用邮箱登录。</p>') + config + button('继续本地使用', 'close-editor', '', 'subtle')}</div>`)
}

async function enterWorkspace(info) {
  workspaceVersion++
  workspaceReady = false
  if (dialog.open) closeReport()
  if (completion.open) completion.close()
  dialog.replaceChildren()
  opening = true
  reports = []
  report = null
  commandDraft = ''
  conversationText = ''
  resetGreeting()
  displayWorkspace(info)
  await load('home')
  workspaceReady = true
  warmGreeting()
  void tick()
}

async function refreshWorkspace() {
  try {
    if (!workspaceReady) return
    const info = await api('workspace')
    if (info.busy) return
    if (info.email !== currentAccount) {
      const signedOut = !info.email
      await enterWorkspace(info)
      if (signedOut) showWorkspace(info)
      return
    }
    const changed = Boolean(info.email && info.updates !== lastCloudUpdate)
    if (!changed || (!editor.open && !dialog.open && !page.contains(document.activeElement))) {
      displayWorkspace(info)
      if (changed) await load()
    }
  } catch { /* Local status is refreshed again on the next poll. */ }
}

async function api(path, data, signal) {
  const response = await fetch('api/' + path, data === undefined ? { signal } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), signal,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? '应用请求失败。')
  return result
}
function query(module, period, date) {
  const params = new URLSearchParams()
  if (period) params.set('period', period)
  if (date) params.set('date', date)
  return api('business/' + module + (params.size ? '?' + params.toString() : ''))
}
const social = (action, payload = {}) => api('social', { action, payload })
const apply = (module, action, args = {}) => api('business/' + module, { action, args })
const nav = (view) => `<button type="button" class="nav-item" data-view="${view}" aria-label="${names[view]}">${ico(view)}<span>${names[view]}</span></button>`
$('#navigation').innerHTML = nav('home') + '<div class="nav-label">业务模块</div>' + Object.keys(names).slice(1, -1).map(nav).join('')
$('#settings-nav').innerHTML = ico('settings') + '<span>秘书设置</span>'
if (isAndroid) {
  const bottom = $('#bottom-navigation')
  bottom.hidden = false
  bottom.innerHTML = [['apps','应用'],['tasks','事项'],['planner','规划'],['home','总览'],['mine','我的']].map(([view,label]) =>
    '<button type="button" data-view="' + view + '">' + ico(view) + '<span>' + label + '</span></button>').join('')
}

function toast(message) {
  const target = $('#toast')
  target.textContent = message
  target.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { target.hidden = true }, 3200)
}
function syncStatus(status) {
  secretaryState = status
  const target = $('#secretary-state')
  target.dataset.state = status
  target.title = ({ idle: '待命', busy: '处理中', warning: '预警', announcing: '汇报中' })[status]
}
Object.defineProperty(window, 'deskSecretary', { get: () => ({
  status: secretaryState, summary: (report ?? manual)?.summary ?? '', snapshot: structuredClone((report ?? manual)?.snapshot ?? null),
}) })
function syncConfig(config) {
  const key = JSON.stringify([config.enabled, config.voice, config.voiceAvailable, config.persona, config.model])
  if (key !== greetingKey) { resetGreeting(); greetingKey = key }
  state.config = config
  document.querySelectorAll('.floating,.top-secretary').forEach((control) => { control.hidden = !config.enabled })
  window.rixuDesktop?.setVisible(config.enabled)
  if (workspaceReady) warmGreeting()
}
async function load(view = state.view) {
  const current = ++version
  let data
  let stats
  const infoRequest = api('secretary')
  let dataRequest
  if (view === 'home') {
    dataRequest = Promise.all([query('today'), query('focus', 'day'), query('habits'), query('sleep', 'week')])
  } else if (view === 'planner') {
    dataRequest = query('planner', state.plannerPeriod, state.plannerDate)
  } else if (view === 'finance') {
    dataRequest = Promise.all([query('finance'), query('ledger', state.ledgerPeriod, state.ledgerDate)]).then(([finance, ledger]) => ({ ...finance, ledger }))
  } else if (view === 'health') {
    dataRequest = query('health', undefined, state.healthDate)
  } else if (['friends','moments'].includes(view)) {
    dataRequest = currentAccount ? social(view === 'friends' ? 'directory' : 'feed').catch((error) => ({ error: error.message })) : null
  } else if (!['apps','find','mine','settings'].includes(view)) {
    dataRequest = query(view, view === 'focus' ? state.focusPeriod : view === 'sleep' ? state.sleepPeriod : undefined)
  }
  const [info, viewData] = await Promise.all([infoRequest, dataRequest])
  if (current !== version) return
  syncConfig(info.config)
  manual = info.report
  if (view === 'home') {
    const [today, focus, habits, sleep] = viewData
    data = today
    stats = { focus, habits, sleep }
  } else {
    data = viewData
  }
  if (!state.today || view === 'home' || view === 'schedule' || view === 'planner') {
    state.today = data?.today ?? manual.date
  }
  state.view = view
  state.email = currentAccount
  document.body.dataset.view = view
  state.data = data
  state.stats = stats
  document.querySelectorAll('.nav-item, .brand').forEach((item) => {
    if (item.dataset.view === view) item.setAttribute('aria-current', 'page')
    else item.removeAttribute('aria-current')
  })
  const activeTab = ['tasks','planner','home','mine'].includes(view) ? view : ['settings','friends'].includes(view) ? 'mine' : 'apps'
  $('#bottom-navigation').querySelectorAll('button').forEach((item) => {
    if (item.dataset.view === activeTab) item.setAttribute('aria-current','page')
    else item.removeAttribute('aria-current')
  })
  $('#breadcrumb').textContent = isAndroid ? names[view] : '工作台 / ' + names[view]
  $('#top-date').textContent = new Date(state.today + 'T12:00:00').toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
  if (['health', 'finance'].includes(view)) paintJournal()
  else page.innerHTML = views[view](state)
  if (view === 'schedule') centerDate(false)
  updateTimer()
}
async function openPlanner(period, date, focusSelector) {
  state.plannerPeriod = period
  state.plannerDate = date
  await load('planner')
  if (state.view === 'planner') page.querySelector(focusSelector)?.focus({ preventScroll: true })
}
function editorView(title, content) {
  editor.innerHTML = `<header class="dialog-head"><h2 id="editor-title">${title}</h2><button class="icon-button" type="button" data-action="close-editor" aria-label="关闭">${ico('close')}</button></header><div class="dialog-body">${content}</div>`
  if (!editor.open) editor.showModal()
  updateEnergy(editor.querySelector('form'))
}
const fieldDate = (name, label, value, optional = false) => field(name, label, value, { type: 'date', optional })
const fieldTime = (name, label, value, optional = false) => field(name, label, value, { type: 'time', optional })
const opts = (values) => values.map((value) => [value, value])
async function showRecord(module, id, kind, defaults = {}) {
  let data = state.view === module ? state.data : null
  if (!data) data = await query(module)
  if (module === 'goals') return editorView(id ? '编辑目标' : '新建目标', goalEditor(data.goals.find((item) => item.id === id), state.today))
  let fields
  let command = id ? 'edit' : 'create'
  let title = id ? '编辑' : '新建'
  const pick = (items) => id ? items.find((item) => item.id === id) ?? {} : {}
  if (module === 'tasks') {
    if (kind === 'category') return editorView('新建事项分类', form(module, kind, field('name', '分类名称', '', { attrs: 'maxlength="24"' })))
    const item = pick(data.tasks)
    title += '事项'
    fields = field('title', '事项名称', item.title, { attrs: 'maxlength="100"' }) +
      field('category', '事项分类', item.category ?? defaults.category ?? (state.category === '*' ? data.categories[0] : state.category), { options: opts(data.categories) }) +
      fieldDate('date', '安排日期', item.date ?? defaults.date ?? state.today) + fieldTime('time', '开始时间（可选）', item.time, true) +
      field('quadrant', '象限', item.quadrant ?? defaults.quadrant ?? 1, { options: quadrants.map((name, i) => [i, name]) }) +
      field('note', '事项备注', item.note, { type:'textarea', rows:3, max:2000, optional:true })
  } else if (module === 'notes') {
    if (kind === 'type') return editorView('新建备忘录类型', form(module, kind, field('name', '类型名称', '', { attrs: 'maxlength="24"' })))
    const item = pick(data.notes)
    title += '备忘录'
    fields = field('title', '标题', item.title ?? defaults.title) +
      field('type', '备忘录类型', item.type ?? (state.noteType === '*' ? data.types[0] : state.noteType), { options: opts(data.types) }) +
      field('body', '正文', item.body, { type: 'textarea', optional: true, rows: 8 })
  } else if (module === 'holidays') {
    const item = pick(data)
    title += '节日'
    fields = field('name', '节日名称', item.name) + fieldDate('date', '节日日期', item.date ?? state.today) +
      numeric('advance', '提前提醒天数', item.advance ?? 3, 0, 365) + field('yearly', '每年重复', item.yearly ?? true, { type: 'checkbox' })
  } else if (module === 'habits') {
    const item = pick(data)
    title += '习惯'
    fields = field('name', '习惯名称', item.name) + field('emoji', '气泡符号', item.emoji ?? '✦', { attrs: 'maxlength="12"' }) +
      field('image', '气泡图片（可选）', '', { type: 'file', optional: true, attrs: 'accept="image/png,image/jpeg,image/webp,image/gif"' }) +
      (item.image ? field('removeImage', '移除现有图片', false, { type: 'checkbox' }) : '')
    fields += `<input type="hidden" name="savedImage" value="${esc(item.image)}">`
  } else if (module === 'health') {
    if (kind === 'profile') {
      const p = data.profile ?? {}
      title = '设置体重与热量目标'
      command = 'profile'
      fields = numeric('weight', '当前体重（kg）', data.weight ?? p.weight ?? '', 25, 400, 0.1) + numeric('target', '目标体重（kg）', p.target ?? '', 25, 400, 0.1) +
        numeric('height', '身高（cm）', data.height ?? p.height ?? '', 90, 250, 0.1) + numeric('age', '年龄', p.age ?? '', 18, 100) +
        field('sex', '代谢公式参数', p.sex ?? 'female', { options: [['female', '女性'], ['male', '男性']] }) +
        field('activity', '日常活动量', p.activity ?? 1.2, { options: [[1.2, '久坐'], [1.375, '轻度活动'], [1.55, '中度活动'], [1.725, '较高活动'], [1.9, '高强度活动']] }) +
        numeric('weeks', '目标周期（周）', p.weeks ?? 12, 2, 208) + numeric('exerciseGoal', '日运动消耗目标（千卡，0 为关闭）', p.exerciseGoal ?? 0, 0, 5000)
    } else {
      command = 'record'
      title = kind === 'exercise' ? '记录运动消耗' : '记录热量摄入'
      fields = field('name', '记录名称（可选）', '', { optional: true }) + numeric('amount', '热量（千卡）', '', 1, 15000, 0.1) +
        `<input type="hidden" name="type" value="${kind === 'exercise' ? 'exercise' : 'intake'}">`
    }
  } else if (module === 'finance') {
    const item = pick(data.reminders)
    title += '还款提醒'
    fields = field('name', '还款名称', item.name) + numeric('dueDay', '每月还款日', item.dueDay ?? 15, 1, 31) + numeric('advance', '提前提醒天数', item.advance ?? 3, 0, 31)
  } else if (module === 'focus') {
    title = '暂停番茄钟'
    command = 'pause'
    fields = field('reason', '暂停理由', '', { attrs: 'maxlength="200"' })
  } else if (module === 'sleep') {
    title = '设置异常睡眠规则'
    command = 'settings'
    fields = fieldTime('late', '最晚入睡时间', data.settings.late) + numeric('minHours', '最低时长（小时）', data.settings.minHours, 1, 24, 0.1)
  } else if (module === 'cycle') {
    title += '经期记录'
    if (kind === 'settings') {
      title = '设置经期周期'
      command = 'settings'
      fields = numeric('length', '周期长度（天）', data.settings.length, 15, 90) + numeric('duration', '经期长度（天）', data.settings.duration, 1, 15) + numeric('advance', '提前提醒天数', data.settings.advance, 0, 30)
    } else {
      const item = pick(data.entries)
      fields = fieldDate('start', '实际开始日期', item.start ?? state.today) + fieldDate('end', '实际结束日期（可选）', item.end, true) +
        field('symptoms', '症状和备注（可选）', item.symptoms, { type: 'textarea', max: 2000, optional: true })
    }
  } else return
  editorView(title, form(module, command, fields, command === 'pause' ? '确认暂停' : '保存', id))
}
async function openTask(id) {
  const { tasks } = await query('tasks')
  const item = tasks.find((task) => task.id === id)
  if (!item) throw new Error('找不到该待办。')
  const attr = `data-module="tasks" data-id="${id}"`
  editorView(esc(item.title), `<p class="muted">${item.date} ${item.time} · ${esc(item.category)} · ${quadrants[item.quadrant]}</p>
    ${item.note ? '<p class="user-text">' + esc(item.note) + '</p>' : ''}<div class="actions">${item.status === 'open' ? button('完成', 'direct', attr + ' data-command="complete"', 'primary') +
      button('延后', 'delay', attr) + button('取消事项', 'direct', attr + ' data-command="cancel"') +
      button('调整象限', 'move-menu', attr + ` data-value="${item.quadrant}"`) : ''}${button('编辑', 'edit', attr)}</div>`)
}
function prepareChime() {
  const Audio = window.AudioContext ?? window.webkitAudioContext
  if (!Audio) return () => {}
  try {
    const audio = new Audio()
    void audio.resume().catch(() => {})
    return (play = true) => {
      if (!play) { void audio.close().catch(() => {}); return }
      const now = audio.currentTime
      const note = audio.createOscillator()
      const level = audio.createGain()
      note.type = 'sine'
      note.frequency.value = 880
      level.gain.setValueAtTime(0.0001, now)
      level.gain.exponentialRampToValueAtTime(0.18, now + 0.012)
      level.gain.exponentialRampToValueAtTime(0.0001, now + 0.43)
      note.connect(level)
      level.connect(audio.destination)
      note.start(now)
      note.stop(now + 0.45)
      note.onended = () => { void audio.close().catch(() => {}) }
    }
  } catch { return () => {} }
}

function celebrate(task) {
  const colors = ['#4187e5','#49ba95','#eb9e52','#a98be7','#ee8296']
  const ribbons = Array.from({ length: 22 }, (_, i) =>
    '<i style="--x:' + ((i * 31) % 100) + '%;--delay:' + ((i * 17) % 360) + 'ms;--drift:' +
    ((i * 19) % 95 - 47) + 'px;--color:' + colors[i % colors.length] + '"></i>').join('')
  completion.innerHTML = '<header class="completion-head"><div class="confetti" aria-hidden="true">' + ribbons + '</div>' +
    '<div class="completion-symbol" aria-hidden="true">✓</div><h2 id="completion-title">事项已完成</h2><p>' + esc(task.category) + '</p>' +
    button(ico('close'), 'close-completion','aria-label="关闭完成弹窗"','icon-button') + '</header>' +
    '<div class="completion-details"><h3>' + esc(task.title) + '</h3><dl><dt>安排</dt><dd>' + esc(task.date + ' ' + (task.time || '全天')) +
    '</dd><dt>完成时间</dt><dd>' + esc(new Date(task.closedAt).toLocaleString('zh-CN')) + '</dd></dl>' +
    '<form class="form" data-form="completion" data-id="' + esc(task.id) + '">' +
    field('note','事项备注',task.note,{type:'textarea',rows:4,max:2000,optional:true}) +
    '<p class="form-error" role="status"></p><div class="actions"><button type="submit" class="button primary">保存备注</button>' +
    button('关闭', 'close-completion') + '</div></form></div>'
  if (!completion.open) completion.showModal()
}

async function openChat(peer) {
  const data = await social('chat',{ peer })
  editorView('与 ' + esc(data.name) + ' 聊天', chat(data,peer) + button('刷新消息','friend-chat','data-id="' + esc(peer) + '"','compact'))
  const feed = editor.querySelector('.chat-feed')
  feed.scrollTop = feed.scrollHeight
}

async function delayForm(id, via) {
  const data = await query('tasks')
  const item = data.tasks.find((task) => task.id === id)
  if (!item) throw new Error('待办已不存在。')
  const date = shift(item.date > state.today ? item.date : state.today, 1)
  editorView('延后事项', form(via || 'tasks', 'delay', fieldDate('date', '新的日期', date) + fieldTime('time', '新的开始时间（可选）', item.time, true), '确认延后', id))
}

let speechPlayback
function stopSpeech() {
  speechPlayback?.abort()
  speechPlayback = null
}

function closeReport() {
  stopSpeech()
  dictation.cancel()
  dictationStatus = { mode: 'idle', message: '' }
  dialog.close()
}

async function prepareSpeech(text, signal) {
  const response = await fetch('api/secretary/speech', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal,
  })
  if (!response.ok) throw new Error((await response.json()).error ?? '语音合成失败。')
  return response.blob()
}

async function playSpeech(blob, started) {
  stopSpeech()
  const playback = new AbortController()
  speechPlayback = playback
  if (nativePlayback) {
    try { await nativePlayback(blob, playback.signal, started) }
    finally { if (speechPlayback === playback) speechPlayback = null }
    return
  }
  const url = URL.createObjectURL(blob)
  const audio = new Audio(url)
  try {
    await new Promise((resolve, reject) => {
      audio.onended = resolve
      audio.onerror = () => reject(new Error('音频无法播放。'))
      playback.signal.addEventListener('abort', resolve, { once: true })
      audio.play().then(() => { if (!playback.signal.aborted) started() }, reject)
    })
  } catch (error) {
    if (!playback.signal.aborted) throw error
  } finally {
    audio.pause()
    URL.revokeObjectURL(url)
    if (speechPlayback === playback) speechPlayback = null
  }
}

function paintGreeting() {
  const bubble = $('#greeting-text')
  if (bubble) bubble.textContent = conversationText || greeting?.text || '正在整理提醒…'
  const output = $('#greeting-audio-status')
  if (output) {
    output.textContent = state.config?.voice ? greeting?.error || (!state.config.voiceAvailable && isAndroid ? '请在秘书设置中连接百炼语音。' : '') : ''
    output.hidden = !output.textContent
  }
}

function resetGreeting() {
  greeting?.controller.abort()
  greeting = null
  stopSpeech()
}

function warmGreeting() {
  if (greeting || !workspaceReady || !state.config?.enabled) return greeting
  const draft = { controller: new AbortController(), text: '', blob: null, played: false, error: '' }
  greeting = draft
  const { signal } = draft.controller
  const withVoice = state.config.voice && state.config.voiceAvailable
  draft.ready = (async () => {
    try {
      const { text } = await api('secretary/greeting', {}, signal)
      if (greeting !== draft) return
      draft.text = text
      paintGreeting()
      if (withVoice) draft.blob = await prepareSpeech(text, signal)
    } catch (error) {
      if (!signal.aborted) {
        if (!draft.text) { draft.text = '老板，暂时无法整理提醒。'; paintGreeting() }
        else { draft.error = error.message; draft.errorVisit = Math.max(1, panelVisit); paintGreeting() }
      }
    }
  })()
  return draft
}

async function presentGreeting(visit) {
  const draft = warmGreeting()
  if (!draft || draft.played) return
  await draft.ready
  if (visit !== panelVisit || !dialog.open || greeting !== draft || conversationText || dictationStatus.mode !== 'idle' || !state.config?.voice) return
  if (draft.error && !draft.blob && state.config.voiceAvailable && visit > draft.errorVisit) {
    draft.errorVisit = visit
    draft.error = ''
    paintGreeting()
    try { draft.blob = await prepareSpeech(draft.text, draft.controller.signal) }
    catch (error) { if (!draft.controller.signal.aborted) { draft.error = error.message; paintGreeting() } }
  }
  if (visit !== panelVisit || !dialog.open || greeting !== draft || conversationText || dictationStatus.mode !== 'idle' || !draft.blob) return
  draft.error = ''
  paintGreeting()
  try { await playSpeech(draft.blob, () => { draft.played = true; draft.blob = null }) }
  catch (error) {
    draft.error = error.name === 'NotAllowedError' ? '浏览器阻止了播报，请允许此站点播放声音。' : error.message
    paintGreeting()
  }
}

async function refreshReminder(sequence) {
  const { text } = await api('secretary/greeting', {})
  if (!dialog.open || sequence !== commandSequence) return
  conversationText = text
  paintGreeting()
}
function reportRows(items, commands = true) {
  return items.length ? items.map((task) => `<div class="brief-row"><span><strong>${esc(task.title)}</strong><small>${task.date} ${task.time || '全天'}</small></span>${commands && task.status === 'open' ? `<div>${button('完成', 'quick-complete', `data-id="${task.id}"`, 'compact')}${button('延后', 'delay', `data-id="${task.id}" data-via="secretary"`, 'compact')}</div>` : ''}</div>`).join('') : '<p class="muted">暂无记录</p>'
}
function modelKey() {
  const model = state.config?.model
  return model?.enabled ? JSON.stringify([model.protocol, model.address, model.name, model.autoStart]) : ''
}
function paintModelConnection() {
  const status = $('#model-connection')
  if (!status) return
  const { message, status: mode } = modelConnection
  status.textContent = message
  status.dataset.status = mode
  const retry = dialog.querySelector('[data-action=model-reconnect]')
  retry.hidden = mode !== 'offline'
}
async function checkModelConnection() {
  const key = modelKey()
  if (!key) return
  const label = isAndroid ? '外部 AI' : '本地 AI'
  const check = { key, status: 'checking', message: `正在连接${label}…` }
  modelConnection = check
  paintModelConnection()
  try {
    const result = await api('secretary/model-connect', {})
    check.status = result.state
    check.message = result.state === 'online' ? `${label}在线 · ` + result.name : `${label}未启用`
  } catch (error) {
    check.status = 'offline'
    check.message = `${label}未就绪。` + error.message
  } finally {
    if (modelConnection === check && key === modelKey()) paintModelConnection()
  }
}
function showReport(result, keepCommand = '') {
  report = result
  syncStatus(result.status)
  const { snapshot, kind } = result
  const evening = kind === 'evening'
  const isManual = kind === 'manual'
  const title = isManual ? '秘书面板' : evening ? '晚间简报' : '晨间简报'
  const { calories } = snapshot
  dialog.innerHTML = `<header class="dialog-head"><div><div class="brief-mark">${ico('habits')}</div><h2 id="report-title">${title}</h2></div><button type="button" class="icon-button" data-action="close-report" aria-label="关闭">${ico('close')}</button></header>
    <div class="dialog-body">${reports.length && (reports.length > 1 || isManual) ? `<div class="segments report-tabs">${reports.map(({ kind: tab }) =>
      button(tab === 'evening' ? '晚间简报' : '晨间简报', 'report-tab', `data-value="${tab}" aria-pressed="${tab === kind}"`)).join('')}</div>` : ''}
    <details class="brief-details"><summary>${isManual ? '查看安排' : '简报详情'}</summary>
    ${evening ? `<div class="brief-block"><h3>今日已完成</h3>${reportRows(snapshot.done, false)}</div>
      <div class="brief-block"><h3>逾期待办</h3>${reportRows(snapshot.overdue)}</div><div class="brief-block"><h3>今日延后</h3>${reportRows(snapshot.delayed)}</div>
      <div class="brief-block"><h3>热量收支</h3><p>摄入 ${calories.intake} 千卡 · ${calories.intakeStatus}${calories.intakeGoal ? '（预算 ' + calories.intakeGoal + ' 千卡）' : ''}</p>
      <p>运动 ${calories.exercise} 千卡 · ${calories.exerciseStatus}${calories.exerciseGoal ? '（目标 ' + calories.exerciseGoal + ' 千卡）' : ''}</p></div>
      <div class="actions">${button('安排明日事项', 'tomorrow')}${button('撰写今日复盘', 'reflection')}${button('开启睡眠记录', 'quick-sleep')}</div>` :
      `<div class="brief-block"><h3>高优先级</h3>${reportRows(snapshot.priority)}</div><div class="brief-block"><h3>今日待办</h3>${reportRows(snapshot.pending.filter((task) => !snapshot.priority.some((item) => item.id === task.id)))}</div>
      <div class="brief-block"><h3>最近开始</h3>${reportRows(snapshot.upcoming, false)}</div>`}
    <div class="actions">${go(evening ? '打开清单' : '打开日程', evening ? 'tasks' : 'schedule')}${evening ? go('打开健康', 'health') : ''}${isManual ? button('查看今日收尾', 'manual-evening', '', 'compact subtle') : button('标记已知', 'ack', '', 'compact subtle')}</div></details>
    ${modelKey() ? `<div class="model-connection"><p id="model-connection" role="status"></p>${button('重新连接', 'model-reconnect', 'hidden', 'compact')}</div>` : ''}
    <form class="command-form" data-form="command"><div><input name="text" id="secretary-command" aria-label="给秘书发指令" maxlength="300" value="${esc(keepCommand)}" placeholder="例如：本周番茄统计、下次还款" required><button type="submit" class="button primary">发送</button></div>
    <div class="dictation-controls"><button type="button" class="button compact dictate" data-action="dictate" aria-pressed="false">${ico('mic')}<span>语音识别</span></button><span id="dictation-status" role="status"></span></div></form>
    <div class="pet-greeting"><img src="secretary-portrait.png" alt="" draggable="false"><div class="pet-bubble"><p id="greeting-text" aria-live="polite"></p><small id="greeting-audio-status" role="status" hidden></small></div></div></div>`
  paintGreeting()
  paintDictation()
  const opened = !dialog.open
  if (opened) {
    dialog.showModal()
    void presentGreeting(++panelVisit)
  }
  if (opened || modelConnection.key !== modelKey()) void checkModelConnection()
  else paintModelConnection()
}
async function refreshReport() {
  const current = report
  const latest = await api('secretary?kind=' + (current?.kind ?? 'manual'))
  if (latest.report.kind === 'manual') manual = latest.report
  if (dialog.open && current === report) showReport(latest.report, $('#secretary-command')?.value ?? '')
}
function presentDue(due) {
  if (!due.length) return
  commandDraft = $('#secretary-command')?.value ?? commandDraft
  reports = [...reports.filter((item) => !due.some(({ kind }) => item.kind === kind)), ...due]
  if (dialog.open && !dialog.querySelector('form[aria-busy="true"]')) showReport(due[0], commandDraft)
  else if (!dialog.open) syncStatus('announcing')
}
async function tick() {
  if (running || !workspaceReady) return
  running = true
  const workspace = workspaceVersion
  try {
    const info = await api('ready')
    if (workspace !== workspaceVersion) return
    if (state.today && info.today !== state.today) {
      state.today = info.today
      if (!editor.open && state.view !== 'settings' && !page.contains(document.activeElement)) await load()
    }
    reports = reports.filter((item) => item.date === info.today)
    const trigger = opening ? 'open' : 'clock'
    const due = await api('secretary/due', { trigger })
    if (workspace !== workspaceVersion) return
    opening = false
    presentDue(due)
  } catch (error) {
    if (!state.data && !state.config) page.textContent = error.message
  } finally { running = false }
}
function updateTimer() {
  const timer = state.view === 'focus' ? state.data?.timer : null
  const shown = focusCurrent ?? timer
  if (!shown) return
  $('#float-clock').textContent = clockText(shown)
  const output = $('#countdown')
  if (timer && output) output.textContent = clockText(timer)
}
function clockText(timer) {
  if (timer.status === 'choice') return timer.phase === 'focus' ? '专注结束' : '休息结束'
  const seconds = Math.max(0, Math.ceil((timer.status === 'paused' ? timer.remaining : timer.endsAt - Date.now()) / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':')
}
function finishedPrompt(timer) {
  const title = timer.phase === 'focus' ? '本轮专注结束' : '休息结束'
  focusFinish.innerHTML = `<header class="dialog-head"><h2 id="focus-finish-title">${title}</h2></header>
    <div class="dialog-body"><p>${esc(timer.task)} · 第 ${timer.round} / ${timer.rounds} 轮${timer.round === timer.rounds ? ' · 已完成设定轮数' : ''}</p>${focusChoices(timer)}<p class="form-error" aria-live="polite"></p></div>`
  if (!focusFinish.open) focusFinish.showModal()
}
async function syncFocus() {
  if (focusPolling) return
  focusPolling = true
  try {
    const { timer, native } = await api('focus/desktop')
    const key = timer ? [timer.id, timer.round, timer.phase, timer.status, timer.endsAt].join('/') : ''
    const changed = key !== focusKey
    focusKey = key
    focusCurrent = timer
    focusFloat.hidden = !timer || native
    if (timer) {
      const phase = timer.phase === 'rest' ? '休息' : '专注'
      $('#float-task').textContent = timer.task + ' · ' + (timer.status === 'paused' ? '已暂停' : phase)
      updateTimer()
    }
    const show = timer?.status === 'choice' && !native
    if (show && (changed || !focusFinish.open)) finishedPrompt(timer)
    if (!show && focusFinish.open) focusFinish.close()
    if (changed && state.view === 'focus') await load()
  } catch {
    // The next refresh can recover from a local service restart.
  } finally { focusPolling = false }
}
focusFinish.addEventListener('cancel', (event) => event.preventDefault())

function modelValues(args) {
  return { enabled: args.modelEnabled, protocol: args.modelProtocol, address: args.modelAddress, name: args.modelName, autoStart: args.modelAutoStart }
}

async function formValues(node) {
  const result = {}
  for (const input of node.elements) {
    if (!input.name) continue
    if (input.type === 'number') result[input.name] = input.valueAsNumber
    else if (input.type === 'checkbox') result[input.name] = input.checked
    else if (input.type === 'file') {
      const file = input.files[0]
      if (file) {
        if (file.size > 320 * 1024) throw new Error('图片须小于 320 KB。')
        result[input.name] = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(new Error('无法读取图片。'))
          reader.readAsDataURL(file)
        })
      }
    } else result[input.name] = input.value
  }
  for (const key of ['quadrant', 'activity']) if (key in result) result[key] = Number(result[key])
  if (node.dataset.module === 'habits') {
    result.image ??= result.removeImage ? '' : (result.savedImage ?? '')
    delete result.savedImage
    delete result.removeImage
  }
  if (node.dataset.id) result.id = node.dataset.id
  return result
}
document.addEventListener('submit', async (event) => {
  const node = event.target
  if (node.dataset.form === 'workspace') {
    event.preventDefault()
    const buttons = [...node.querySelectorAll('button[type=submit]')]
    if (buttons.some((item) => item.disabled)) return
    const action = event.submitter?.value || node.dataset.command
    buttons.forEach((item) => { item.disabled = true })
    try {
      const previous = currentAccount
      const values = Object.fromEntries(new FormData(node))
      if (node.elements.password) node.elements.password.value = ''
      const info = await api('workspace', { action, ...values })
      if (previous !== info.email) {
        startupLogin = false
        editor.close()
        await enterWorkspace(info)
        if (info.conflict || info.error) showWorkspace(info)
      } else showWorkspace(info)
    } catch (error) { node.querySelector('.form-error').textContent = error.message }
    finally { buttons.forEach((item) => { item.disabled = false }) }
    return
  }
  if (['statement-file', 'statement-confirm'].includes(node.id)) {
    event.preventDefault()
    const submit = node.querySelector('button[type=submit]')
    if (submit.disabled) return
    submit.disabled = true
    const message = node.querySelector('.form-error')
    try {
      if (node.id === 'statement-file') {
        const file = node.elements.file.files[0]
        if (!file || !/\.xlsx$/i.test(file.name) || file.size > 4 * 1024 * 1024) throw new Error('请选择 4 MB 以内的 .xlsx 工作簿。')
        message.textContent = '正在读取并分类账单…'
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result.split(',')[1])
          reader.onerror = () => reject(new Error('无法读取工作簿。'))
          reader.readAsDataURL(file)
        })
        statement = await api('ledger/statement', { file: data, useModel: node.elements.useModel.checked })
        if (editor.open && node.isConnected) editorView('核对待导入流水', statementPreview(statement, state.data.ledger))
      } else {
        const selections = [...node.querySelectorAll('tbody select')]
        const entries = statement.entries.map((item, index) => ({ ...item, category: selections[index].value, account: node.elements.account.value }))
        const result = await apply('ledger', 'import', { key: statement.key, entries })
        editor.close()
        await load()
        toast('已导入 ' + result.count + ' 条流水')
      }
    } catch (error) { message.textContent = error.message }
    finally { submit.disabled = false }
    return
  }
  if (!node.dataset.form) return
  event.preventDefault()
  const submit = node.querySelector('button[type=submit]')
  if (submit.disabled) return
  submit.disabled = true
  const errorOutput = node.querySelector('.form-error')
  if (errorOutput) errorOutput.textContent = ''
  try {
    if (node.dataset.form === 'goal') {
      const args = readGoal(node)
      if (args.kind === 'multi' && !args.children.length) throw new Error('请至少添加一个子目标。')
      await apply('goals',node.dataset.id ? 'edit' : 'create',{ ...args, id:node.dataset.id })
      editor.close()
      await load('goals')
      toast('目标已保存')
      return
    }
    if (node.dataset.form === 'completion') {
      await apply('tasks','note',{ id:node.dataset.id, note:node.elements.note.value })
      completion.close()
      await load()
      toast('备注已保存')
      return
    }
    if (node.dataset.form === 'social') {
      const command = node.dataset.command
      let data = Object.fromEntries(new FormData(node))
      if (command === 'profile') data = { ...data, zone:Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...Object.fromEntries(['schedule','habits','focus','goals'].map((key)=>[key,node.elements[key].checked])) }
      if (command === 'publish') { data.image = await preparePhoto(node.elements.photo.files[0]); delete data.photo }
      if (command === 'send') data.peer = node.dataset.id
      if (command === 'comment') data.post = node.dataset.id
      await social(command, data)
      if (command === 'send') { if (editor.open && node.isConnected) await openChat(data.peer); return }
      if (editor.open && node.isConnected) editor.close()
      await load()
      toast(({ request:'已提交申请。对方接受后会出现在好友列表。', profile:'展示设置已保存', comment:'评论已发出', publish:'动态已发布' })[command])
      return
    }
    const args = await formValues(node)
    const { module, command } = node.dataset
    if (node.dataset.form === 'cloud-model') {
      node.elements.apiKey.value = ''
      if (errorOutput) errorOutput.textContent = '正在连接模型服务…'
      await api('secretary/cloud-model', { ...args, clear: event.submitter?.value === 'clear' })
      await load('settings')
      toast(event.submitter?.value === 'clear' ? '已清除 API 密钥' : '外部大模型已连接')
    } else if (node.dataset.form === 'voice-service') {
      node.elements.apiKey.value = ''
      if (errorOutput) errorOutput.textContent = '正在验证百炼语音…'
      await api('secretary/voice-service', { ...args, clear: event.submitter?.value === 'clear' })
      resetGreeting()
      await load('settings')
      toast(event.submitter?.value === 'clear' ? '已清除独立语音密钥' : '百炼语音已连接')
    } else if (node.dataset.form === 'settings') {
      args.custom = Object.fromEntries(['morning', 'evening', 'query', 'success'].map((key) => [key, args['copy-' + key]]))
      if (!isAndroid) args.model = modelValues(args)
      await api('secretary/config', args)
      if (!args.enabled) {
        reports = []
        stopSpeech()
      }
      await load('settings')
      toast('秘书设置已保存')
      await tick()
    } else if (node.dataset.form === 'command') {
      dictation.cancel()
      const seq = ++commandSequence
      syncStatus('busy')
      node.setAttribute('aria-busy', 'true')
      stopSpeech()
      conversationText = '正在处理指令…'
      paintGreeting()
      const result = await api('secretary/command', args)
      if (!dialog.open || seq !== commandSequence) return
      if (result.changed) {
        await load()
        if (seq !== commandSequence || !dialog.open) return
        const failed = result.steps?.filter((step) => step.failed) ?? []
        if (failed.length) { conversationText = failed.map((step) => step.message).join(' '); paintGreeting() }
        else { conversationText = ''; paintGreeting(); void refreshReminder(seq).catch(() => {}) }
        await refreshReport()
      } else {
        if (result.report) showReport(result.report, args.text)
        conversationText = result.report?.summary ?? result.message
        paintGreeting()
      }
      syncStatus(report?.status ?? 'idle')
    } else {
      if (module === 'secretary') {
        const result = await api('secretary/quick', { module: 'tasks', action: command, args })
        toast(result.message)
      } else {
        if (module === 'health' && command === 'catalog-item' && !args.image && args.id && !args.removeImage) args.image = state.data[args.kind].find((item) => item.id === args.id)?.image ?? ''
        await apply(module, command, args)
        if (module === 'focus') void syncFocus()
        toast(command === 'start' && module === 'focus' ? '番茄钟已开始' : '已保存')
      }
      const returnToCatalog = editor.open && module === 'health' && catalog && ['catalog-item', 'catalog-delete'].includes(command)
      if (editor.open && !returnToCatalog) editor.close()
      await load()
      if (returnToCatalog) paintCatalog()
      if (dialog.open) await refreshReport()
    }
  } catch (error) {
    if (node.dataset.form === 'command') {
      if (dialog.open && node.isConnected) {
        conversationText = error.message
        paintGreeting()
        syncStatus(report?.status ?? 'idle')
      }
    } else if (errorOutput) errorOutput.textContent = error.message
    else toast(error.message)
  } finally { submit.disabled = false; node.removeAttribute('aria-busy') }
})

document.addEventListener('change', (event) => {
  const target = event.target
  if (target.matches('[data-goal-toggle]')) {
    target.disabled = true
    void apply('goals','toggle',{ id:target.dataset.id, step:target.dataset.step, done:target.checked }).then(() => {
      const expanded = [...page.querySelectorAll('.goal-card details')].map((item)=>item.open)
      return load('goals').then(() => page.querySelectorAll('.goal-card details').forEach((item,index) => { item.open = !!expanded[index] }))
    }).catch((error) => { target.checked = !target.checked; target.disabled = false; toast(error.message) })
    return
  }
  if (target.name === 'kind' && target.form?.dataset.form === 'goal') {
    const steps = target.form.querySelector('.goal-group')
    steps.hidden = steps.disabled = target.value !== 'multi'
    if (!steps.hidden && !steps.querySelector('[data-goal-node]')) steps.querySelector('.goal-children').insertAdjacentHTML('beforeend',goalNode())
    return
  }
  const repaint = () => paintJournal()
  if (target.dataset.journalDate && target.value) {
    if (target.dataset.journalDate === 'finance') state.ledgerDate = target.value
    else state.healthDate = target.value
    void load().catch((error) => toast(error.message))
  }
  if (target.dataset.trend) {
    state.ledgerLines = [...page.querySelectorAll('[data-trend]:checked')].map((input) => input.dataset.trend)
    repaint()
    page.querySelector(`[data-trend="${target.dataset.trend}"]`)?.focus()
  }
  const node = target.form
  const options = (input, values) => { input.replaceChildren(...values.map(([value, label]) => new Option(label, value))) }
  if (node?.dataset.module === 'ledger' && node.dataset.command === 'account' && target.name === 'group') options(node.elements.type, state.data.ledger.accountTypes[target.value].map((value) => [value, value]))
  if (node?.dataset.module === 'ledger' && node.dataset.command === 'entry' && target.name === 'type') {
    options(node.elements.category, [['', '未分类'], ...state.data.ledger.categories.filter((item) => item.type === target.value).map((item) => [item.id, item.name])])
    node.elements.to.disabled = target.value !== 'transfer'
  }
  if (node?.dataset.module === 'health' && node.dataset.command === 'record' && target.name === 'type') {
    node.elements.meal.disabled = target.value === 'exercise'
    if (target.value === 'exercise') node.elements.meal.value = ''
  }
  updateEnergy(node)
  if (event.target.id === 'model-list-picker' && event.target.value) {
    $('[name=modelName]').value = event.target.value
    $('#model-test-result').textContent = '已填入模型标识。可先测试连接，再保存设置。'
  }
  if (['modelAddress', 'modelProtocol'].includes(event.target.name)) {
    $('#model-list-field').hidden = true
    $('#model-test-result').textContent = ''
  }
  if (event.target.id === 'planner-date' && event.target.value && event.target.validity.valid) {
    const date = event.target.value
    openPlanner(state.plannerPeriod, date, '#planner-date').catch((error) => toast(error.message))
  }
  if (event.target.id === 'task-category') {
    state.category = event.target.value
    load().catch((error) => toast(error.message))
  }
  if (event.target.name === 'template') $('#custom-templates').hidden = event.target.value !== 'custom'
  if (event.target.name === 'modelProtocol') {
    $('#model-autostart').hidden = event.target.value !== 'compatible'
    const address = $('[name=modelAddress]')
    if (['http://127.0.0.1:11434', 'http://127.0.0.1:1234', ''].includes(address.value)) {
      address.value = event.target.value === 'ollama' ? 'http://127.0.0.1:11434' : 'http://127.0.0.1:1234'
    }
  }
})
document.addEventListener('input', (event) => {
  if (event.target.matches('.catalog-search')) {
    catalog.search = event.target.value
    $('.catalog-items').innerHTML = catalogList(state.data, catalog)
  }
  if (event.target.name === 'quantity') updateEnergy(event.target.form)
})
document.addEventListener('click', async (event) => {
  if (Date.now() < suppressClickUntil && event.target.closest('#content')) {
    event.preventDefault()
    return
  }
  const control = event.target.closest('button[data-view],button[data-action]')
  if (!control || control.disabled) return
  const { view, action, module, id, kind, value, command, date, quadrant, via, category, session, round, phase } = control.dataset
  try {
    if (view) {
      if (dialog.open) closeReport()
      await load(view)
      window.scrollTo(0, 0)
      return
    }
    switch (action) {
      case 'workspace': return showWorkspace(await api('workspace'))
      case 'workspace-action': {
        if (['local', 'cloud', 'migrate'].includes(command) && !window.confirm(({ local: '用这台电脑的工作区替换云端版本？', cloud: '用云端工作区替换这台电脑的账号数据？', migrate: '将本机旧工作区合并到当前账号，并同步到云端？' })[command])) return
        control.disabled = true
        try {
          const info = await api('workspace', ['local', 'cloud'].includes(command) ? { action: 'resolve', choice: command } : { action: command })
          if (command === 'logout') await enterWorkspace(info)
          else await load()
          showWorkspace(info)
        } catch (error) { showWorkspace(await api('workspace')); toast(error.message) }
        finally { control.disabled = false }
        return
      }
      case 'journal-ledger-tab': state.ledgerTab = value; return paintJournal()
      case 'journal-period': state.ledgerPeriod = value; return await load()
      case 'journal-editor': {
        if (module === 'health') catalog = null
        return editorView(...(module === 'ledger' ? ledgerEditor(state.data.ledger, kind, id, isAndroid) : healthEditor(state.data, kind, id)))
      }
      case 'journal-catalog':
        catalog = { kind, meal: control.dataset.meal, tab: 'all', search: '' }
        return paintCatalog()
      case 'journal-catalog-tab': catalog.tab = value; catalog.search = ''; return paintCatalog()
      case 'journal-custom': return editorView(...catalogItemEditor(state.data, kind, id))
      case 'journal-pick': return editorView(...quantityEditor(state.data, kind, id, control.dataset.meal))
      case 'journal-portion': {
        control.disabled = true
        try {
          await apply('health', 'catalog-record', { kind, item: id, meal: control.dataset.meal, date: state.data.anchor, quantity: 1 })
          editor.close()
          await load()
          toast('已记 1 份套餐')
        } finally { control.disabled = false }
        return
      }
      case 'journal-delete': {
        const catalogKind = ['foods', 'sports', 'presets'].includes(kind)
        const command = module === 'ledger' ? kind + '-delete' : catalogKind ? 'catalog-delete' : kind === 'measurement' ? 'measurement-delete' : 'delete'
        return editorView('删除记录', '<p class="muted">确定删除这条记录？</p>' + form(module, command, catalogKind ? `<input type="hidden" name="kind" value="${kind}">` : '', '确认删除', id))
      }
      case 'model-reconnect': return await checkModelConnection()
      case 'new': return await showRecord(module, null, kind, { date, quadrant, category })
      case 'edit': return await showRecord(module, id)
      case 'task': return await openTask(id)
      case 'delay': return await delayForm(id, via)
      case 'move-menu': return editorView('调整象限', form('tasks', 'move', field('quadrant', '目标象限', value, { options: quadrants.map((name, i) => [i, name]) }), '保存', id))
      case 'close-editor': return editor.close()
      case 'close-report': return closeReport()
      case 'dictate': {
        if (control.closest('form')?.getAttribute('aria-busy') === 'true') return
        stopSpeech()
        if (!isAndroid && !state.config?.voiceService?.available) $('#secretary-command')?.focus()
        return await dictation.toggle(state.config?.voiceService?.available)
      }
      case 'close-completion': return completion.close()
      case 'goal-child': {
        const parent = control.closest('[data-goal-node]') ?? control.closest('.goal-group')
        if (parent.closest('form').querySelectorAll('[data-goal-node]').length >= 50) { toast('最多添加 50 个子目标。'); return }
        const children = parent.querySelector(':scope > .goal-children')
        children.insertAdjacentHTML('beforeend', goalNode({}, Number(parent.dataset.depth || 0) + 1))
        children.lastElementChild.querySelector('input').focus()
        return
      }
      case 'goal-remove': return control.closest('[data-goal-node]').remove()
      case 'social-reload': return await load()
      case 'find-friend': return editorView('查找好友',searchFriend())
      case 'friend-space': {
        const space = await social('space',{ peer:id })
        return editorView('好友空间',friendSpace(space))
      }
      case 'friend-chat': return await openChat(id)
      case 'friend-respond':
        await social('respond',{ peer:id, status:value })
        return await load('friends')
      case 'compose-post': return editorView('发布动态',compose())
      case 'comment-post': return editorView('发表评论',comment(id))
      case 'post-like':
        control.disabled = true
        try { await social('like',{ post:id, liked:value !== 'true' }); return await load('moments') }
        finally { control.disabled = false }
      case 'remove-post':
        if (!window.confirm('删除这条动态？')) return
        await social('delete-post',{ post:id })
        return await load('moments')
      case 'delete': return editorView('删除记录', '<p class="muted">删除后将无法在应用中恢复。</p>' + form(module, 'delete', '', '确认删除', id))
      case 'direct': {
        control.disabled = true
        const chime = module === 'tasks' && command === 'complete' ? prepareChime() : null
        let completed = false
        try {
          const record = await apply(module, command, id ? { id } : {})
          if (module === 'focus') void syncFocus()
          if (editor.open) editor.close()
          if (chime) { completed = true; chime(); celebrate(record) }
          await load()
          if (!completed) toast(({ cancel: '事项已取消', complete: '事项已完成', check: '打卡成功', start: '已开始记录', end: '已结束记录', undo: '已撤销一次' })[command] ?? '已更新')
        } finally { if (!completed) chime?.(false); control.disabled = false }
        return
      }
      case 'offset': return selectDate(Number(value))
      case 'step-date': return selectDate(state.offset + Number(value))
      case 'schedule-add': return await showRecord('tasks', null, null, { date: shift(state.today, state.offset) })
      case 'planner-period': return await openPlanner(value, state.plannerDate, '[data-action=planner-period][aria-pressed=true]')
      case 'planner-day': return await openPlanner('day', date, '.planner-day[data-selected]')
      case 'planner-date': {
        const direction = control.dataset.direction
        const focus = direction ? '[data-direction=' + direction + ']' : '.planner-jump button'
        return await openPlanner(state.plannerPeriod, date, focus)
      }
      case 'task-mode':
        if (state.mode !== value) {
          state.mode = value
          localStorage.setItem('desk-task-mode', value)
          page.innerHTML = views.tasks(state)
          $('.task-board').dataset.enter = value
          page.querySelector('[data-action=task-mode][aria-pressed=true]')?.focus({ preventScroll: true })
        }
        return
      case 'task-status': state.taskStatus = value; return await load()
      case 'note-type': state.noteType = value; return await load()
      case 'focus-period': state.focusPeriod = value; return await load()
      case 'sleep-period': state.sleepPeriod = value; return await load()
      case 'focus-open':
        if (focusCurrent?.status === 'choice') return finishedPrompt(focusCurrent)
        return await load('focus')
      case 'focus-choice': {
        const actions = control.closest('.actions')
        actions.querySelectorAll('button').forEach((node) => { node.dataset.wasDisabled = String(node.disabled); node.disabled = true })
        try {
          await apply('focus', command, { session, round: Number(round), phase })
          await syncFocus()
          if (state.view === 'focus') await load()
        } finally {
          actions.querySelectorAll('button').forEach((node) => { node.disabled = node.dataset.wasDisabled === 'true' })
        }
        return
      }
      case 'model-test': {
        const output = $('#model-test-result')
        output.textContent = '正在运行一次测试推理…'
        control.disabled = true
        try {
          const args = await formValues(control.closest('form'))
          const result = await api('secretary/model-test', modelValues(args))
          output.textContent = result.message
        } catch (error) {
          output.textContent = error.message
        } finally { control.disabled = false }
        return
      }
      case 'model-list': {
        const form = control.closest('form')
        const output = form.querySelector('#model-test-result')
        const field = form.querySelector('#model-list-field')
        const picker = form.querySelector('#model-list-picker')
        const { modelProtocol, modelAddress, modelName } = form.elements
        const protocol = modelProtocol.value
        const address = modelAddress.value
        field.hidden = true
        output.textContent = '正在获取本机模型列表…'
        control.disabled = true
        try {
          const { models } = await api('secretary/model-list', { protocol, address })
          if (protocol !== modelProtocol.value || address !== modelAddress.value) return
          picker.replaceChildren(new Option('选择模型', ''), ...models.map((id) => new Option(id, id)))
          picker.value = models.includes(modelName.value) ? modelName.value : ''
          field.hidden = models.length === 0
          output.textContent = models.length ? '已获取 ' + models.length + ' 个模型。选择后可运行测试。' : '服务未列出模型。请在模型工具中先加载模型。'
        } catch (error) {
          if (protocol === modelProtocol.value && address === modelAddress.value) output.textContent = error.message
        } finally { control.disabled = false }
        return
      }
      case 'secretary': {
        if (workspaceReady && state.config?.enabled && manual && !dialog.open) showReport(reports.at(-1) ?? manual, commandDraft)
        return
      }
      case 'report-tab': {
        if (reports.some((item) => item.kind === value)) {
          const latest = await api('secretary?kind=' + value)
          if (dialog.open) showReport(latest.report, $('#secretary-command')?.value ?? commandDraft)
        }
        return
      }
      case 'manual-evening': {
        const result = await api('secretary/command', { text: '晚间简报' })
        if (dialog.open) showReport(result.report, $('#secretary-command')?.value ?? commandDraft)
        return
      }
      case 'ack':
        await api('secretary/known', { date: report.date, kind: report.kind })
        reports = reports.filter((item) => item.kind !== report.kind)
        if (reports.length) {
          const latest = await api('secretary?kind=' + reports[0].kind)
          if (dialog.open) showReport(latest.report, $('#secretary-command')?.value ?? commandDraft)
        } else closeReport()
        toast('已标记为已知')
        return
      case 'tomorrow': return await showRecord('tasks', null, null, { date: report.snapshot.tomorrow })
      case 'reflection': return await showRecord('notes', null, null, { title: report.date + ' 今日复盘' })
      case 'quick-complete':
      case 'quick-sleep': {
        control.disabled = true
        const chime = action === 'quick-complete' ? prepareChime() : null
        let completed = false
        try {
          const payload = action === 'quick-complete' ? { module: 'tasks', action: 'complete', args: { id } } : { module: 'sleep', action: 'start', args: {} }
          const result = await api('secretary/quick', payload)
          if (chime) { completed = true; chime(); celebrate(result.value) }
          await load()
          await refreshReport()
          if (dialog.open) void refreshReminder(++commandSequence).catch(() => {})
        } finally { if (!completed) chime?.(false); control.disabled = false }
      }
    }
  } catch (error) {
    if (focusFinish.open && control.closest('#focus-finish')) $('#focus-finish .form-error').textContent = error.message
    else if (dialog.open && control.closest('#report')) { conversationText = error.message; paintGreeting() }
    else if (editor.open && control.closest('#editor')) {
      let message = editor.querySelector('.form-error')
      if (!message) {
        message = document.createElement('p')
        message.className = 'form-error'
        message.setAttribute('role', 'alert')
        editor.querySelector('.dialog-body').append(message)
      }
      message.textContent = error.message
    } else toast(error.message)
  }
})
window.rixuDesktop?.onSecretary(() => {
  if (startupLogin) return
  $('[data-action="secretary"].top-secretary')?.click()
})
setInterval(refreshWorkspace, 8000)
editor.addEventListener('close', () => {
  if (!startupLogin) return
  startupLogin = false
  void api('workspace').then(enterWorkspace).catch((error) => toast(error.message))
})
dialog.addEventListener('close', () => {
  if (dialog.open) return
  ++commandSequence
  ++panelVisit
  stopSpeech()
  dictation.cancel()
  dictationStatus = { mode: 'idle', message: '' }
  if (!workspaceReady) return
  commandDraft = $('#secretary-command')?.value ?? commandDraft
  conversationText = ''
  report = null
  syncStatus(reports.length ? 'announcing' : 'idle')
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { dictation.cancel(); stopSpeech() }
})

function centerDate(animate) {
  const strip = $('#day-strip')
  const selected = strip?.querySelector('[aria-pressed=true]')
  if (!selected) return
  const x = selected.getBoundingClientRect().left - strip.getBoundingClientRect().left
  strip.scrollTo({ left: strip.scrollLeft + x - (strip.clientWidth - selected.offsetWidth) / 2,
    behavior: animate && !reducedMotion.matches ? 'smooth' : 'instant' })
}
function selectDate(value) {
  const deck = $('#schedule-list')
  if (!deck) return
  state.offset = Math.max(-7, Math.min(7, value))
  deck.querySelectorAll('[data-day-offset]').forEach((card) => {
    const slot = Number(card.dataset.dayOffset) - state.offset
    const distance = Math.abs(slot)
    if (slot !== 0 && card.contains(document.activeElement)) deck.focus({ preventScroll: true })
    card.dataset.slot = String(slot)
    card.style.setProperty('--slot', slot)
    card.style.setProperty('--distance', distance)
    card.style.setProperty('--layer', 8 - distance)
    card.querySelector('.card-scroll').inert = slot !== 0
    if (slot) card.setAttribute('aria-hidden', 'true')
    else card.removeAttribute('aria-hidden')
  })
  $('#day-strip').querySelectorAll('button').forEach((node) => node.setAttribute('aria-pressed', String(Number(node.dataset.value) === state.offset)))
  page.querySelectorAll('[data-action=step-date]').forEach((node) => { node.disabled = Math.abs(state.offset + Number(node.dataset.value)) > 7 })
  centerDate(true)
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
let gesture = null
function dragTarget(event) {
  return document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-quadrant]')
}
page.addEventListener('keydown', (event) => {
  if (!event.target.closest('#schedule-list') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  selectDate(state.offset + (event.key === 'ArrowLeft' ? -1 : 1))
})
page.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return
  const target = event.target
  const item = target.closest('[data-quadrant] [data-task-id][data-open=true]')
  const vertical = target.closest('.card-scroll')
  const horizontal = target.closest('#day-strip,.lane-board,#schedule-list')
  if (!item && !vertical && !horizontal) return
  const deck = horizontal?.id === 'schedule-list' ? horizontal : null
  gesture = {
    pointer: event.pointerId, x: event.clientX, y: event.clientY, item, vertical, horizontal, deck,
    sideCard: deck ? target.closest('[data-day-offset]:not([data-slot="0"])') : null,
    left: horizontal?.scrollLeft ?? 0, top: vertical?.scrollTop ?? 0, last: event.clientY, time: performance.now(), velocity: 0,
  }
  if (item) {
    const pending = gesture
    gesture.timer = setTimeout(() => {
      if (gesture !== pending || !item.isConnected) return
      pending.mode = 'task'
      item.classList.add('dragging')
      item.setPointerCapture(pending.pointer)
    }, 320)
  }
})
window.addEventListener('pointermove', (event) => {
  if (gesture?.pointer !== event.pointerId) return
  const dx = event.clientX - gesture.x
  const dy = event.clientY - gesture.y
  if (!gesture.mode && Math.hypot(dx, dy) > 8) {
    clearTimeout(gesture.timer)
    const destination = Math.abs(dy) > Math.abs(dx) ? 'vertical' : 'horizontal'
    if (!gesture[destination]) { gesture = null; return }
    gesture.mode = destination
    gesture[destination].setPointerCapture(event.pointerId)
    gesture.horizontal?.classList.add('swiping')
  }
  if (gesture.mode === 'task') {
    const target = dragTarget(event)
    if (target !== gesture.target) {
      gesture.target?.classList.remove('drop-target')
      target?.classList.add('drop-target')
      gesture.target = target
    }
  } else if (gesture.mode === 'vertical') {
    const moment = performance.now()
    gesture.velocity = (gesture.last - event.clientY) / Math.max(1, moment - gesture.time)
    gesture.last = event.clientY
    gesture.time = moment
    gesture.vertical.scrollTop = gesture.top - dy
  } else if (gesture.mode === 'horizontal') {
    if (gesture.deck) {
      const outward = (state.offset === -7 && dx > 0) || (state.offset === 7 && dx < 0)
      gesture.deck.style.setProperty('--drag-x', (dx * (outward ? .23 : .80)) + 'px')
    } else gesture.horizontal.scrollLeft = gesture.left - dx
  }
})
function release(event, cancelled = false) {
  if (gesture?.pointer !== event.pointerId) return
  const { item, mode, timer, target, deck, sideCard, horizontal, vertical, x, velocity, time } = gesture
  gesture = null
  clearTimeout(timer)
  item?.classList.remove('dragging')
  target?.classList.remove('drop-target')
  horizontal?.classList.remove('swiping')
  deck?.style.removeProperty('--drag-x')
  if (cancelled) return
  if (!mode) {
    if (sideCard) selectDate(Number(sideCard.dataset.dayOffset))
    return
  }
  suppressClickUntil = Date.now() + 230
  if (mode === 'task' && target && item.closest('[data-quadrant]') !== target) {
    apply('tasks', 'move', { id: item.dataset.taskId, quadrant: Number(target.dataset.quadrant) }).then(() => load()).catch((error) => toast(error.message))
  } else if (mode === 'horizontal' && deck && Math.abs(event.clientX - x) > 38) {
    selectDate(state.offset + (event.clientX < x ? 1 : -1))
  } else if (mode === 'vertical' && performance.now() - time < 100) {
    vertical.scrollBy({ top: Math.max(-170, Math.min(170, velocity * 90)), behavior: reducedMotion.matches ? 'instant' : 'smooth' })
  }
}
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', (event) => release(event, true))
page.addEventListener('contextmenu', (event) => {
  if (event.target.closest('[data-task-id]')) event.preventDefault()
})

const grip = $('#focus-grip')
let floatingGrip = null
grip.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || !event.isPrimary) return
  const { left, top } = focusFloat.getBoundingClientRect()
  floatingGrip = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top }
  grip.setPointerCapture(event.pointerId)
})
grip.addEventListener('pointermove', (event) => {
  if (event.pointerId !== floatingGrip?.id) return
  focusFloat.style.left = Math.max(0, Math.min(innerWidth - focusFloat.offsetWidth, event.clientX - floatingGrip.x)) + 'px'
  focusFloat.style.top = Math.max(0, Math.min(innerHeight - focusFloat.offsetHeight, event.clientY - floatingGrip.y)) + 'px'
  focusFloat.style.right = 'auto'
  focusFloat.style.bottom = 'auto'
})
grip.addEventListener('lostpointercapture', () => { floatingGrip = null })

async function initialize() {
  const info = await api('workspace')
  if (info.configured && !info.email) {
    startupLogin = true
    showWorkspace(info)
    return
  }
  await enterWorkspace(info)
}
initialize().catch((error) => { page.textContent = error.message })
void syncFocus()
setInterval(updateTimer, 250)
setInterval(syncFocus, 900)
setInterval(tick, 5000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    void tick()
    void syncFocus()
  }
})
