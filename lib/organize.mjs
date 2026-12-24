import { atDay, create, date, day, daysBetween, fail, find, number, remove, shift, span, time, words } from './core.mjs'

export function ordered(tasks) {
  return tasks.slice().sort((a, b) => a.date.localeCompare(b.date) || (a.time || '24:00').localeCompare(b.time || '24:00') || a.createdAt - b.createdAt)
}
function addType(types, data) {
  const label = words(data.name, '分类名称', 24)
  if (types.includes(label)) fail('这个分类已存在。')
  if (types.length >= 30) fail('最多可以设置 30 个分类。')
  types.push(label)
  return { name: label }
}
function category(value, types) {
  if (!types.includes(value)) fail('请先创建此分类。')
  return value
}
export function taskActions(state, action, data, now) {
  if (action === 'category') return addType(state.categories, data)
  if (action === 'create' || action === 'edit') {
    const fields = {
      title: words(data.title, '事项名称'), category: category(data.category, state.categories),
      date: date(data.date), time: data.time ? time(data.time) : '',
      quadrant: number(data.quadrant, '象限', 0, 3, true),
    }
    if (data.note !== undefined) fields.note = words(data.note, '事项备注', 2000, true)
    if (action === 'create') return create(state.tasks, { ...fields, status: 'open', createdAt: now, changes: [] })
    return Object.assign(find(state.tasks, data.id, '事项'), fields)
  }
  const task = find(state.tasks, data.id, '事项')
  if (action === 'note') { task.note = words(data.note ?? '', '事项备注', 2000, true); return task }
  if (task.status !== 'open') fail('这项待办已处理。')
  if (action === 'move') {
    task.quadrant = number(data.quadrant, '象限', 0, 3, true)
  } else if (action === 'delay') {
    const target = date(data.date)
    const targetTime = data.time === undefined ? task.time : data.time ? time(data.time) : ''
    if (target < day(now) || target < task.date || (target === task.date && (!targetTime || targetTime <= (task.time || '00:00')))) fail('请选择比当前安排更晚的日期或时间。')
    task.changes.push({ type: 'delay', at: now, from: task.date, to: target })
    task.date = target
    task.time = targetTime
  } else if (action === 'complete' || action === 'cancel') {
    task.status = action === 'complete' ? 'done' : 'canceled'
    task.closedAt = now
  } else fail('无法识别待办操作。')
  return task
}
export function noteActions(state, action, data, now) {
  if (action === 'type') return addType(state.noteTypes, data)
  if (action === 'delete') return remove(state.notes, data.id)
  const item = {
    title: words(data.title, '备忘录标题'), type: category(data.type, state.noteTypes),
    body: words(data.body ?? '', '备忘录正文', 15000, true), updatedAt: now,
  }
  if (action === 'create') return create(state.notes, item)
  if (action === 'edit') return Object.assign(find(state.notes, data.id), item)
  return fail('无法识别备忘录操作。')
}
export function holidayActions(state, action, data) {
  if (action === 'delete') return remove(state.holidays, data.id)
  const item = { name: words(data.name, '节日名称'), date: date(data.date), yearly: data.yearly === true, advance: number(data.advance, '提前天数', 0, 365, true) }
  if (action === 'create') return create(state.holidays, item)
  if (action === 'edit') return Object.assign(find(state.holidays, data.id), item)
  return fail('无法识别节日操作。')
}
export function holidayView(items, today) {
  return items.map((item) => {
    let next = item.date
    if (item.yearly && next < today) {
      const suffix = next.slice(4)
      let year = Number(today.slice(0, 4))
      do {
        next = String(year++) + suffix
      } while (next < today || (suffix === '-02-29' && (Number(next.slice(0, 4)) % 4 !== 0 || (Number(next.slice(0, 4)) % 100 === 0 && Number(next.slice(0, 4)) % 400 !== 0))))
    }
    const remaining = daysBetween(today, next)
    return { ...item, next, remaining, remind: remaining >= 0 && remaining <= item.advance }
  }).sort((a, b) => a.next.localeCompare(b.next))
}
export function habitActions(state, action, data, now) {
  if (action === 'delete') return remove(state.habits, data.id)
  if (action === 'check' || action === 'undo') {
    const item = find(state.habits, data.id, '习惯')
    const today = day(now)
    item.counts[today] = Math.max(0, (item.counts[today] ?? 0) + (action === 'check' ? 1 : -1))
    if (!item.counts[today]) delete item.counts[today]
    return item
  }
  const name = words(data.name, '习惯名称', 60)
  const image = data.image ?? ''
  if (typeof image !== 'string' || image.length > 450000 || (image && !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(image))) fail('请选择不超过 320 KB 的 PNG、JPEG、WebP 或 GIF 图片。')
  const emoji = words(data.emoji ?? '✦', '气泡符号', 12)
  if (action === 'create') return create(state.habits, { name, image, emoji, counts: {} })
  if (action === 'edit') return Object.assign(find(state.habits, data.id), { name, image, emoji })
  return fail('无法识别习惯操作。')
}
export function reminderDate(today, dueDay) {
  const [year, month] = today.split('-').map(Number)
  let target = day(new Date(year, month - 1, Math.min(dueDay, new Date(year, month, 0).getDate())))
  if (target < today) target = day(new Date(year, month, Math.min(dueDay, new Date(year, month + 1, 0).getDate())))
  return target
}
export function financeActions(state, action, data) {
  if (action === 'plan') {
    return state.finance.plan = {
      years: number(data.years, '目标年限', 1, 75, true), spend: number(data.spend, '月开支', 1, 10000000),
      age: number(data.age, '起薪年龄', 14, 85, true), assets: number(data.assets, '现有本金', 0, 1000000000),
      withdrawal: number(data.withdrawal, '提取率', 1, 20),
    }
  }
  if (action === 'delete') return remove(state.finance.reminders, data.id)
  const fields = { name: words(data.name, '还款名称'), dueDay: number(data.dueDay, '每月还款日', 1, 31, true), advance: number(data.advance, '提前天数', 0, 31, true) }
  if (action === 'create') return create(state.finance.reminders, fields)
  if (action === 'edit') return Object.assign(find(state.finance.reminders, data.id), fields)
  return fail('无法识别财务操作。')
}
export function financeView(state, today) {
  const { plan, reminders } = state.finance
  const results = plan && (() => {
    const target = plan.spend * 12 / (plan.withdrawal / 100)
    const saving = Math.max(0, target - plan.assets) / (plan.years * 12)
    return { target, saving, income: saving + plan.spend, targetAge: plan.age + plan.years }
  })()
  return { plan, results, reminders: reminders.map((item) => {
    const next = reminderDate(today, item.dueDay)
    const remaining = daysBetween(today, next)
    return { ...item, next, remaining, remind: remaining <= item.advance }
  }).sort((a, b) => a.next.localeCompare(b.next)) }
}
export function schedule(state, today) {
  return ordered(state.tasks.filter((task) => task.date >= shift(today, -7) && task.date <= shift(today, 7)))
}

export function plannerView(tasks, selected, period, today) {
  if (!['day', 'week', 'month', 'year'].includes(period)) fail('请选择日、周、月或年视图。')
  const anchor = date(selected ?? today)
  const [start, end] = span(period, anchor)
  function step(direction) {
    if (period === 'day' || period === 'week') return shift(anchor, direction * (period === 'week' ? 7 : 1))
    const current = atDay(anchor)
    const month = new Date(current.getFullYear(), current.getMonth() + direction * (period === 'year' ? 12 : 1), 1)
    const lastDay = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    month.setDate(Math.min(current.getDate(), lastDay))
    return day(month)
  }
  return {
    anchor, today, start, end, period, previous: step(-1), next: step(1),
    tasks: ordered(tasks.filter((task) => task.status !== 'canceled' && task.date >= start && task.date < end)),
  }
}
