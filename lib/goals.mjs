import { create, date, day, fail, find, remove, words } from './core.mjs'

const leaf = (item) => item.children.length ? item.children.flatMap(leaf) : [item]
const percent = (items) => items.length ? Math.round(items.filter((item) => item.done).length * 100 / items.length) : 0

export function goalsView(goals, today) {
  const year = today.slice(0, 4)
  const annual = goals.filter((item) => item.start <= year + '-12-31' && item.end >= year + '-01-01')
  return { today, year, goals: goals.map((item) => ({ ...item, progress: percent(leaf(item)) })), progress: percent(annual.flatMap(leaf)) }
}

export function goalsAction(state, action, data, now) {
  if (action === 'delete') return remove(state.goals, data.id)
  if (action === 'toggle') {
    const item = find(leaf(find(state.goals, data.id, '目标')), data.step || data.id, '子目标')
    if (typeof data.done !== 'boolean') fail('请选择目标状态。')
    item.done = data.done
    return item
  }
  if (action !== 'create' && action !== 'edit') fail('无法识别目标操作。')
  const old = action === 'edit' ? find(state.goals, data.id, '目标') : null
  const start = date(data.start)
  const end = date(data.end)
  if (end < start) fail('结束日期不能早于开始日期。')
  if (!Array.isArray(data.children) || (data.kind === 'multi' && !data.children.length)) fail('请添加多级目标的子目标。')
  let count = 0
  const usedIds = new Set()
  const build = (children, previous, depth = 1) => {
    if (!Array.isArray(children) || (depth > 5 && children.length)) fail('目标最多支持五层子目标。')
    return children.map((child) => {
      if (++count > 50 || !child || typeof child !== 'object') fail('每个目标最多支持 50 个子目标。')
      const earlier = previous.find((item) => item.id === child.id)
      if (earlier && usedIds.has(earlier.id)) fail('子目标重复。')
      if (earlier) usedIds.add(earlier.id)
      const values = { title: words(child.title, '子目标名称', 100), body: words(child.body ?? '', '子目标内容', 2000, true),
        done: earlier?.done ?? false, children: build(child.children ?? [], earlier?.children ?? [], depth + 1) }
      return earlier ? { id: earlier.id, ...values } : create([], values)
    })
  }
  const fields = { title: words(data.title, '目标名称', 100), body: words(data.body ?? '', '目标内容', 4000, true), start, end,
    children: build(data.children, old?.children ?? []), updatedAt: now }
  return old ? Object.assign(old, fields) : create(state.goals, { ...fields, done: false, created: day(now) })
}
