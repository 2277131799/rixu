import { atDay, clock, create, date, day, daysBetween, fail, number, remove, shift, span, time, words } from './core.mjs'
import { catalogActions, catalogView, meals } from './health-catalog.mjs'

export function healthActions(state, action, data, now) {
  const health = state.health
  if (action === 'profile') {
    if (!['female', 'male'].includes(data.sex)) fail('请选择基础代谢公式参数。')
    return health.profile = {
      weight: number(data.weight, '当前体重', 25, 400), target: number(data.target, '目标体重', 25, 400),
      height: number(data.height, '身高', 90, 250), age: number(data.age, '年龄', 18, 100, true),
      sex: data.sex, activity: number(data.activity, '日常活动系数', 1.2, 1.9), weeks: number(data.weeks, '目标周期', 2, 208, true),
      exerciseGoal: number(data.exerciseGoal ?? 0, '日运动消耗目标', 0, 5000),
    }
  }
  if (action === 'delete') return remove(health.entries, data.id)
  if (action === 'record') {
    if (!['intake', 'exercise'].includes(data.type)) fail('请选择摄入或运动。')
    if (data.meal && (data.type !== 'intake' || !meals.includes(data.meal))) fail('请选择餐次。')
    return create(health.entries, { type: data.type, amount: number(data.amount, '热量', 1, 15000), name: words(data.name ?? '', '记录名称', 100, true), date: date(data.date ?? day(now)), ...(data.meal ? { meal: data.meal } : {}), at: now })
  }
  return catalogActions(health, action, data, now)
}
export function healthView(state, today, selected) {
  const { profile, entries } = state.health
  const anchor = date(selected ?? today)
  const catalog = catalogView(state.health, anchor)
  const todayEntries = entries.filter((entry) => entry.date === anchor)
  const intake = todayEntries.filter((entry) => entry.type === 'intake').reduce((sum, entry) => sum + entry.amount, 0)
  const exercise = todayEntries.filter((entry) => entry.type === 'exercise').reduce((sum, entry) => sum + entry.amount, 0)
  const estimate = profile && (() => {
    const base = 10 * catalog.weight + 6.25 * catalog.height - 5 * profile.age + (profile.sex === 'male' ? 5 : -161)
    const maintenance = Math.round(base * profile.activity)
    const adjustment = (profile.target - catalog.weight) * 7700 / (profile.weeks * 7)
    const minimum = profile.sex === 'male' ? 1500 : 1200
    const target = Math.max(minimum, Math.round(maintenance + Math.max(-500, Math.min(500, adjustment))))
    return { maintenance, target }
  })()
  return { profile, entries, todayEntries, anchor, today, ...catalog, intake, exercise, net: intake - exercise, estimate }
}

export function sleepActions(state, action, data, now) {
  const sleep = state.sleep
  if (action === 'settings') return sleep.settings = { late: time(data.late), minHours: number(data.minHours, '最低睡眠时长', 1, 24) }
  if (action === 'delete') return remove(sleep.entries, data.id)
  if (action === 'start') {
    if (sleep.active !== null) fail('睡眠记录已在进行。')
    sleep.active = now
    return { start: now }
  }
  if (action === 'end') {
    if (sleep.active === null) fail('请先开始睡眠记录。')
    if (now < sleep.active) fail('系统时间早于入睡时间。')
    const entry = create(sleep.entries, { start: sleep.active, end: now, date: day(now), minutes: Math.round((now - sleep.active) / 60000) })
    sleep.active = null
    return entry
  }
  return fail('无法识别睡眠操作。')
}
function sleepFlags(entry, settings) {
  const toMinute = (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
  const eveningClock = (value) => (toMinute(value) + 720) % 1440
  return [
    eveningClock(clock(entry.start)) > eveningClock(settings.late) && '晚于设定入睡时间',
    (entry.end - entry.start) / 3600000 < settings.minHours && '睡眠时长低于目标',
  ].filter(Boolean)
}
export function sleepView(state, today, period) {
  const { active, settings, entries } = state.sleep
  const [start, end] = span(period, today)
  const selected = entries.filter((entry) => entry.date >= start && entry.date < end).map((entry) => ({ ...entry, flags: sleepFlags(entry, settings) }))
  const byDay = new Map()
  for (const entry of selected) byDay.set(entry.date, (byDay.get(entry.date) ?? 0) + entry.minutes)
  const average = (totals) => totals.length ? Math.round(totals.reduce((sum, minutes) => sum + minutes, 0) / totals.length) : 0
  const bars = []
  for (let dateKey = start; dateKey < end;) {
    const next = period === 'year' ? (() => {
      const d = atDay(dateKey)
      d.setMonth(d.getMonth() + 1)
      return day(d)
    })() : shift(dateKey, 1)
    const totals = [...byDay].filter(([date]) => date >= dateKey && date < next).map(([, minutes]) => minutes)
    bars.push({ label: period === 'year' ? Number(dateKey.slice(5, 7)) + '月' : dateKey.slice(5), minutes: average(totals), recorded: totals.length })
    dateKey = next
  }
  return { active, settings, bars, start, end, average: average([...byDay.values()]), nights: byDay.size, anomalies: selected.filter((entry) => entry.flags.length).length, entries: selected.slice().reverse() }
}

export function cycleActions(state, action, data, now) {
  const cycle = state.cycle
  if (action === 'settings') return cycle.settings = {
    length: number(data.length, '周期长度', 15, 90, true), duration: number(data.duration, '经期天数', 1, 15, true),
    advance: number(data.advance, '提前提醒天数', 0, 30, true),
  }
  if (action === 'delete') return remove(cycle.entries, data.id)
  const start = date(data.start)
  const end = data.end ? date(data.end) : ''
  if (start > day(now) || (end && (end < start || end > day(now)))) fail('请输入有效的实际开始和结束日期。')
  if (cycle.entries.some((item) => item.id !== data.id && item.start === start)) fail('该开始日期已有记录。')
  const fields = { start, end, symptoms: words(data.symptoms ?? '', '症状记录', 2000, true) }
  if (action === 'create') return create(cycle.entries, fields)
  if (action === 'edit') {
    const item = cycle.entries.find((item) => item.id === data.id)
    if (!item) fail('找不到经期记录。')
    return Object.assign(item, fields)
  }
  return fail('无法识别周期操作。')
}
export function cycleView(state, today) {
  const { settings, entries } = state.cycle
  const history = entries.slice().sort((a, b) => b.start.localeCompare(a.start))
  const latest = history[0]
  const next = latest ? shift(latest.start, settings.length) : ''
  const remaining = next ? daysBetween(today, next) : null
  return {
    settings, entries: history, next, remaining,
    predictedEnd: next ? shift(next, settings.duration - 1) : '',
    remind: remaining !== null && remaining <= settings.advance,
  }
}
