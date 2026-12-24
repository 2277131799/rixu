import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export const DAY = 86400000
export const QUADS = ['必做', '计划', '委派', '低优先']
export const DEFAULT_TEMPLATES = {
  concise: { morning: '早上好，今日安排已整理。', evening: '今天辛苦了，以下是今日收尾简报。', query: '已为你调取。', success: '已处理。' },
  formal: { morning: '早间简报已就绪，请查阅今日安排。', evening: '晚间简报已就绪，请查阅今日汇总。', query: '查询结果如下。', success: '指令已执行。' },
}
export const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }) }
export const pad = (value) => String(value).padStart(2, '0')
export function day(value = new Date()) {
  const d = new Date(value)
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export function atDay(value) {
  const [year, month, date] = value.split('-').map(Number)
  const result = new Date(0)
  result.setFullYear(year, month - 1, date)
  result.setHours(0, 0, 0, 0)
  return result
}
export function shift(value, offset) {
  const result = atDay(value)
  result.setDate(result.getDate() + offset)
  return day(result)
}
export function daysBetween(start, end) {
  return Math.round((atDay(end) - atDay(start)) / DAY)
}
export function clock(value = new Date()) {
  const d = new Date(value)
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
export function span(period, today) {
  const d = atDay(today)
  switch (period) {
    case 'day': return [today, shift(today, 1), shift(today, -1)]
    case 'week': {
      const start = shift(today, -((d.getDay() + 6) % 7))
      return [start, shift(start, 7), shift(start, -7)]
    }
    case 'month': return [day(new Date(d.getFullYear(), d.getMonth(), 1)), day(new Date(d.getFullYear(), d.getMonth() + 1, 1)), day(new Date(d.getFullYear(), d.getMonth() - 1, 1))]
    case 'year': return [day(new Date(d.getFullYear(), 0, 1)), day(new Date(d.getFullYear() + 1, 0, 1)), day(new Date(d.getFullYear() - 1, 0, 1))]
    default: return fail('无法识别统计周期。')
  }
}
export function words(value, label, max = 100, optional = false) {
  if (typeof value !== 'string' || value.trim().length > max || (!optional && !value.trim())) {
    fail(label + '须填写，且不超过 ' + max + ' 字。')
  }
  return value.trim()
}
export function number(value, label, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    fail(label + '须为 ' + min + ' 至 ' + max + ' 之间的' + (integer ? '整数' : '数字') + '。')
  }
  return value
}
export function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !value.startsWith('2') || day(atDay(value)) !== value) fail('请选择有效日期。')
  return value
}
export function time(value) {
  if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) fail('请选择有效时间。')
  return value
}
export function find(items, id, label = '记录') {
  const item = items.find((item) => item.id === id)
  if (!item) fail('找不到指定' + label + '。')
  return item
}
export function remove(items, id) {
  const index = items.indexOf(find(items, id))
  return items.splice(index, 1)[0]
}
export function create(items, fields) {
  const item = { id: randomUUID(), ...fields }
  items.push(item)
  return item
}

function defaults() {
  return {
    tasks: [], goals: [], categories: ['工作', '学习', '生活'], notes: [], noteTypes: ['工作', '生活', '学习'], holidays: [],
    habits: [], health: { profile: null, entries: [] }, finance: { plan: null, reminders: [] },
    focus: { timer: null, entries: [] }, sleep: { active: null, settings: { late: '01:00', minHours: 6 }, entries: [] },
    cycle: { settings: { length: 28, duration: 5, advance: 2 }, entries: [] },
    secretary: { enabled: true, voice: false, evening: '22:00', template: 'concise', templates: DEFAULT_TEMPLATES, claims: {}, known: {} },
    events: [],
  }
}

export function openStore(path) {
  let state = defaults()
  if (existsSync(path)) {
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    state = { ...state, ...saved, secretary: { ...state.secretary, ...saved.secretary } }
  }
  function replace(draft) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path + '.tmp', JSON.stringify(draft), { encoding: 'utf8', mode: 0o600 })
    renameSync(path + '.tmp', path)
    state = draft
  }
  return {
    read: (select = (snapshot) => snapshot) => structuredClone(select(state)),
    replace,
    change(callback) {
      const draft = structuredClone(state)
      const result = callback(draft)
      replace(draft)
      return structuredClone(result)
    },
  }
}

export function secretaryPreferences(store) {
  return {
    read: () => store.read((state) => state.secretary),
    change: (callback) => store.change((state) => callback(state.secretary)),
  }
}
