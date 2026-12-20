import { atDay, create, day, daysBetween, fail, number, shift, span, words } from './core.mjs'

const MINUTE = 60000
function logFocus(focus, timer, end) {
  if (timer.phase !== 'focus' || end <= timer.startedAt) return
  create(focus.entries, { task: timer.task, start: timer.startedAt, end, session: timer.id, round: timer.round })
}
function begin(timer, phase, now) {
  timer.phase = phase
  timer.status = 'running'
  timer.startedAt = now
  timer.endsAt = now + (phase === 'focus' ? timer.minutes : timer.rest) * MINUTE
}
export function advanceFocus(state, now) {
  const focus = state.focus
  const timer = focus.timer
  if (timer?.status !== 'running' || now < timer.endsAt) return
  logFocus(focus, timer, timer.endsAt)
  timer.status = 'choice'
}
export function focusActions(state, action, data, now) {
  const focus = state.focus
  const timer = focus.timer
  if (action === 'start') {
    if (timer) fail('已有进行中的番茄钟。')
    const task = words(data.task, '专注任务')
    const minutes = number(data.minutes, '专注时长', 1, 240, true)
    const rounds = number(data.rounds, '轮数', 1, 32, true)
    const rest = number(data.rest, '休息时长', 0, 120, true)
    focus.timer = create([], { task, minutes, rounds, rest, round: 1, phase: 'focus', status: 'running', startedAt: now, endsAt: now + minutes * MINUTE, pauses: [] })
    return focus.timer
  }
  if (!timer) fail('当前没有进行中的番茄钟。')
  if (data.session !== undefined && (data.session !== timer.id || data.round !== timer.round || data.phase !== timer.phase || timer.status !== 'choice')) {
    fail('这个轮次已处理，请查看当前计时。')
  }
  if (action === 'rest' || action === 'next') {
    if (timer.status !== 'choice') fail('请等待当前计时结束。')
    if (action === 'rest') {
      if (timer.phase !== 'focus' || !timer.rest) fail('当前没有可开始的休息计时。')
      begin(timer, 'rest', now)
    } else {
      if (timer.round >= timer.rounds) fail('所有设定的专注轮次已完成。')
      timer.round++
      begin(timer, 'focus', now)
    }
    return timer
  }
  if (action === 'pause') {
    if (timer.status !== 'running') fail('当前没有可暂停的计时。')
    const reason = words(data.reason, '暂停理由', 200)
    logFocus(focus, timer, now)
    timer.status = 'paused'
    timer.remaining = timer.endsAt - now
    timer.pauses.push({ at: now, reason })
    return timer
  }
  if (action === 'resume') {
    if (timer.status !== 'paused') fail('请先暂停番茄钟。')
    timer.startedAt = now
    timer.endsAt = now + timer.remaining
    timer.status = 'running'
    return timer
  }
  if (action === 'end') {
    if (timer.status === 'running') logFocus(focus, timer, now)
    focus.timer = null
    return { task: timer.task }
  }
  return fail('无法识别番茄钟操作。')
}
export function focusView(state, today, period, now) {
  const [start, end, previous] = span(period, today)
  const timer = state.focus.timer
  const segments = state.focus.entries.slice()
  if (timer?.status === 'running' && timer.phase === 'focus') segments.push({ task: timer.task, start: timer.startedAt, end: Math.min(now, timer.endsAt) })
  function aggregate(from, to) {
    const lower = +atDay(from)
    const upper = +atDay(to)
    const byTask = new Map()
    let total = 0
    for (const segment of segments) {
      const overlap = Math.max(0, Math.min(segment.end, upper) - Math.max(segment.start, lower))
      if (!overlap) continue
      total += overlap
      byTask.set(segment.task, (byTask.get(segment.task) ?? 0) + overlap)
    }
    return { total, byTask }
  }
  const current = aggregate(start, end)
  const past = aggregate(previous, start)
  const elapsed = Math.max(1, daysBetween(start, shift(today, 1)))
  const precision = (milliseconds) => Math.round(milliseconds / 6000) / 10
  const average = current.total / elapsed
  const priorAverage = past.total / daysBetween(previous, start)
  return {
    timer, start, end, minutes: precision(current.total), average: precision(average),
    previousMinutes: precision(past.total), change: precision(current.total - past.total),
    averageChange: precision(average - priorAverage),
    breakdown: [...current.byTask].sort((a, b) => b[1] - a[1]).map(([task, duration]) => ({ task, minutes: precision(duration), share: duration / current.total })),
  }
}
