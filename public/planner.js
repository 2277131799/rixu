import { add, button, dateLabel, empty, esc, heading, ico, shift, tabs } from './ui.js'

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const periods = [['day', '日'], ['week', '周'], ['month', '月'], ['year', '年']]
const weekdayIndex = (date) => (new Date(date + 'T12:00:00').getDay() + 6) % 7
const shortDate = (date) => Number(date.slice(5, 7)) + '月' + Number(date.slice(8)) + '日'
const validDate = (date) => date >= '2000-01-01' && date <= '2999-12-31'

function dayControl(date, { today, anchor }, inner, count) {
  const label = date + (date === today ? '，今天' : '') + (count === undefined ? '' : '，' + count + ' 项日程')
  return `<button type="button" class="planner-day" data-action="planner-day" data-date="${date}" aria-label="${label}"
    ${date === today ? 'aria-current="date"' : ''} ${date === anchor ? 'data-selected' : ''} ${count ? 'data-scheduled' : ''}
    ${validDate(date) ? '' : 'disabled'}>${inner}</button>`
}

function eventButton(item, compact = false) {
  const finished = item.status === 'done'
  return `<button type="button" class="planner-event" data-action="task" data-id="${esc(item.id)}" data-status="${esc(item.status)}">
    ${compact ? `<small>${item.time || '全天'}</small>` : ''}<strong title="${esc(item.title)}">${esc(item.title)}</strong>
    ${compact ? (finished ? '<span aria-label="已完成">✓</span>' : '') : `<small>${esc(item.category)}${finished ? ' · 已完成' : ''}</small>`}
  </button>`
}

function addOnDate(date) {
  return validDate(date) ? button(ico('plus'), 'new', `data-module="tasks" data-date="${date}" aria-label="${date} 添加日程"`, 'subtle compact') : ''
}

function dayView(data) {
  const startOfWeek = shift(data.anchor, -weekdayIndex(data.anchor))
  const strip = weekdays.map((weekday, i) => {
    const date = shift(startOfWeek, i)
    return dayControl(date, data, `<small>${weekday}</small><strong>${Number(date.slice(8))}</strong>`)
  }).join('')
  const group = new Map()
  for (const item of data.tasks) {
    const time = item.time || '全天'
    if (!group.has(time)) group.set(time, [])
    group.get(time).push(item)
  }
  const groups = [...group.entries()].sort(([first], [second]) =>
    first === '全天' ? -1 : second === '全天' ? 1 : first.localeCompare(second))
  const timeline = groups.length ? groups.map(([time, tasks]) => `<div class="planner-time-row">
    <div class="planner-time">${time}</div><div class="planner-time-items">${tasks.map((item) => eventButton(item)).join('')}</div>
  </div>`).join('') : empty('当天暂无安排', '可为这一天添加日程。')
  return `<div class="planner-day-strip" aria-label="本周日期">${strip}</div>
    <section class="planner-day-panel panel"><header><h2>${esc(dateLabel(data.anchor))}</h2><span>${data.tasks.length} 项</span></header>${timeline}</section>`
}

function weekView(data, byDate) {
  return `<div class="planner-grid-scroll"><div class="planner-week" aria-label="每周日历">${weekdays.map((weekday, i) => {
    const date = shift(data.start, i)
    const items = byDate.get(date) ?? []
    return `<section class="planner-week-cell" ${date === data.today ? 'data-today' : ''}>
      <header>${dayControl(date, data, `<small>${weekday}</small><strong>${Number(date.slice(8))}</strong>`, items.length)}
      ${addOnDate(date)}</header>
      <div class="planner-week-items">${items.length ? items.map((item) => eventButton(item, true)).join('') : '<small class="planner-week-empty">暂无安排</small>'}</div>
    </section>`
  }).join('')}</div></div>`
}

function monthView(data, byDate) {
  const leading = weekdayIndex(data.start)
  const length = Number(shift(data.end, -1).slice(8))
  const cells = Math.ceil((leading + length) / 7) * 7
  const headers = weekdays.map((weekday) => `<span class="planner-calendar-weekday">${weekday}</span>`).join('')
  const days = Array.from({ length: cells }, (_, i) => {
    const date = shift(data.start, i - leading)
    const inMonth = i >= leading && i < leading + length
    const items = byDate.get(date) ?? []
    const dayNumber = Number(date.slice(8))
    const label = inMonth ? dayNumber : Number(date.slice(5, 7)) + '/' + dayNumber
    const more = items.length > 3 ? button('另有 ' + (items.length - 3) + ' 项', 'planner-day',
      `data-date="${date}" aria-label="查看 ${date} 的全部 ${items.length} 项日程"`, 'compact subtle planner-month-more') : ''
    return `<section class="planner-month-cell" ${inMonth ? '' : 'data-outside'} ${date === data.today ? 'data-today' : ''}>
      <header>${dayControl(date, data, `<strong>${label}</strong>`, inMonth ? items.length : undefined)}
      ${inMonth ? addOnDate(date) : ''}</header>
      ${inMonth ? `<div class="planner-month-items">${items.slice(0, 3).map((item) => eventButton(item, true)).join('')}${more}</div>` : ''}
    </section>`
  }).join('')
  return `<div class="planner-grid-scroll"><div class="planner-month-calendar" role="region" aria-label="整月日历">${headers}${days}</div></div>`
}

function yearView(data, byDate) {
  const year = Number(data.anchor.slice(0, 4))
  const compactWeekdays = weekdays.map((value) => `<span>${value.slice(1)}</span>`).join('')
  return `<div class="planner-year" aria-label="十二个月日历">${Array.from({ length: 12 }, (_, month) => {
    const first = year + '-' + String(month + 1).padStart(2, '0') + '-01'
    const length = new Date(year, month + 1, 0).getDate()
    const offset = weekdayIndex(first)
    let total = 0
    const days = Array.from({ length: length }, (_, index) => {
      const date = shift(first, index)
      const count = byDate.get(date)?.length ?? 0
      total += count
      return dayControl(date, data, `<span>${index + 1}</span>`, count)
    }).join('')
    return `<section class="planner-month panel">
      <header><h2>${month + 1} 月</h2><span>${total} 项</span></header>
      <div class="planner-month-days">${compactWeekdays}${'<span aria-hidden="true"></span>'.repeat(offset)}${days}</div></section>`
  }).join('')}</div>`
}

export function planner({ data }) {
  const { period, anchor, start, end, previous, next, today, tasks } = data
  const byDate = new Map()
  for (const task of tasks) {
    if (!byDate.has(task.date)) byDate.set(task.date, [])
    byDate.get(task.date).push(task)
  }
  const year = anchor.slice(0, 4) + ' 年'
  const last = shift(end, -1)
  const title = {
    year,
    month: year + ' ' + Number(anchor.slice(5, 7)) + ' 月',
    day: year + ' ' + shortDate(anchor),
    week: start.slice(0, 4) + ' 年 ' + shortDate(start) + ' – ' +
      (start.slice(0, 4) !== last.slice(0, 4) ? last.slice(0, 4) + ' 年 ' : '') + shortDate(last),
  }[period]
  const unit = { day: '天', week: '周', month: '月', year: '年' }[period]
  const render = { day: dayView, week: weekView, month: monthView, year: yearView }[period]
  const move = (key, date, label) => button(ico('arrow'), 'planner-date',
    `data-date="${date}" aria-label="${label}" data-direction="${key}" ${validDate(date) ? '' : 'disabled'}`, 'planner-arrow')
  return heading('规划', '按日、周、月或年查看日程。点击日期可打开当天规划。', add('添加日程', 'tasks', `data-date="${anchor}"`)) +
    `<div class="planner-toolbar panel">
      <div class="planner-period">${tabs(periods, period, 'planner-period')}
        <div class="planner-jump">${button('今天', 'planner-date', `data-date="${today}"`, 'soft')}
        <input type="date" id="planner-date" min="2000-01-01" max="2999-12-31" value="${anchor}" aria-label="跳转到日期"></div>
      </div>
      <div class="planner-range">${move('previous', previous, '上一' + unit)}<h2>${title}</h2>${move('next', next, '下一' + unit)}</div>
    </div>
    ${render(data, byDate)}`
}
