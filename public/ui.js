export const names = {
  home: '今日总览', tasks: '四象限清单', schedule: '日程', planner: '规划', notes: '备忘录', focus: '番茄钟',
  holidays: '节日提醒', habits: '习惯打卡', health: '健康', finance: '财务管理', sleep: '睡眠记录', cycle: '生理期', apps: '应用', goals: '目标', friends: '好友', find: '好友查找', moments: '朋友圈', mine: '我的', settings: '秘书设置',
}
export const quadrants = ['重要且紧急', '重要不紧急', '不重要但紧急', '不重要不紧急']
export const quadNotes = ['优先处理', '提前安排', '快速处理', '灵活安排']
export const icons = {
  home: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  schedule: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  planner: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M9 13v5m6-5v5M6 15.5h12"/>',
  notes: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8m-8 4h6"/>',
  focus: '<circle cx="12" cy="13" r="8"/><path d="M9 2h6m-3 7v4l3 2m4-9 2-2"/>',
  holidays: '<rect x="3" y="9" width="18" height="4" rx="1"/><path d="M5 13v7h14v-7M12 9v11m0-11C4 10 6 1 10 5c1 1 2 4 2 4zm0 0c8 1 6-8 2-4-1 1-2 4-2 4z"/>',
  habits: '<path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z"/>',
  health: '<path d="M20.8 8.6c0 4-4.9 7.6-8.8 11-3.9-3.4-8.8-7-8.8-11a4.6 4.6 0 0 1 8.8-2 4.6 4.6 0 0 1 8.8 2Z"/>',
  finance: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 9h18m-14 6h4"/>',
  sleep: '<path d="M20 15A8.5 8.5 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z"/>',
  cycle: '<path d="M12 3c3 4 7 8.2 7 12a7 7 0 1 1-14 0c0-3.8 4-8 7-12Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  apps: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  goals: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  friends: '<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3m2-17a3 3 0 0 1 0 6m0 4a5 5 0 0 1 4 5v2"/>',
  find: '<circle cx="10" cy="10" r="6"/><path d="m14.5 14.5 5 5"/>',
  moments: '<circle cx="12" cy="12" r="9"/><path d="m12 6 4 2 2 4-2 4-4 2-4-2-2-4 2-4Z"/>',
  mine: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a8 8 0 0 1 16 0v1"/>',
  chat: '<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-6 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M8 10h.01m4 0h.01m4 0h.01"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
}
export const ico = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] ?? ''}</svg>`
export const esc = (value = '') => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const money = (n) => '¥' + Math.ceil(n).toLocaleString('zh-CN')
export const duration = (n) => n >= 60 ? Math.floor(n / 60) + ' 小时 ' + Math.round(n % 60) + ' 分' : n + ' 分钟'
export const stamp = (n) => new Date(n).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
export const dateLabel = (d) => new Date(d + 'T12:00:00').toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
export function shift(d, offset) {
  const value = new Date(d + 'T12:00:00')
  value.setDate(value.getDate() + offset)
  return [value.getFullYear(), value.getMonth() + 1, value.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}
export function button(label, action, attrs = '', tone = '') {
  return `<button type="button" class="button ${tone}" data-action="${action}" ${attrs}>${label}</button>`
}
export const add = (label, module, attrs = '') => button(ico('plus') + label, 'new', `data-module="${module}" ${attrs}`, 'primary')
export const go = (label, view) => `<button type="button" class="text-button" data-view="${view}">${label} ${ico('arrow')}</button>`
export const heading = (title, sub, actions = '') => `<div class="page-heading"><div><h1>${title}</h1><p>${sub}</p></div><div class="heading-actions">${actions}</div></div>`
export const panel = (title, body, extra = '', className = '') => `<section class="panel ${className}"><div class="panel-head"><h2>${title}</h2>${extra}</div>${body}</section>`
export const empty = (title, hint = '') => `<div class="empty"><span>${esc(title)}</span>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`
export const row = (title, sub, right = '') => `<div class="row"><div class="row-content"><strong>${title}</strong><small>${sub}</small></div><div class="row-actions">${right}</div></div>`
export const badge = (label, tone = '') => `<span class="badge ${tone}">${label}</span>`
export const recordButtons = (module, id, editable = true) =>
  (editable ? button('编辑', 'edit', `data-module="${module}" data-id="${id}"`, 'compact') : '') +
  button('删除', 'delete', `data-module="${module}" data-id="${id}"`, 'compact subtle')
export function tabs(options, active, action) {
  return `<div class="segments">${options.map(([value, label]) => `<button type="button" data-action="${action}" data-value="${esc(value)}" aria-pressed="${String(value) === String(active)}">${label}</button>`).join('')}</div>`
}
export const metric = (label, value, unit = '', detail = '') => `<div class="metric"><span>${label}</span><strong>${value}${unit ? `<small>${unit}</small>` : ''}</strong>${detail ? `<p>${detail}</p>` : ''}</div>`
export const field = (name, label, value = '', opts = {}) => {
  const type = opts.type ?? 'text'
  const data = esc(value)
  const required = opts.optional ? '' : 'required'
  if (type === 'checkbox') return `<label class="field check"><input name="${name}" type="checkbox" ${value ? 'checked' : ''}>${label}</label>`
  if (type === 'textarea') return `<label class="field wide"><span>${label}</span><textarea name="${name}" maxlength="${opts.max ?? 15000}" rows="${opts.rows ?? 5}" ${required}>${data}</textarea></label>`
  if (opts.options) return `<label class="field"><span>${label}</span><select name="${name}">${opts.options.map(([k, text]) => `<option value="${esc(k)}" ${String(k) === String(value) ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`
  return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${type === 'file' ? '' : data}" ${opts.attrs ?? ''} ${required}></label>`
}
export const numeric = (name, label, value, min, max, step = 1) => field(name, label, value, { type: 'number', attrs: `min="${min}" max="${max}" step="${step}"` })
export const form = (module, command, fields, label = '保存', id = '') => `<form class="form" data-form="business" data-module="${module}" data-command="${command}" data-id="${id}"><div class="fields">${fields}</div><p class="form-error" aria-live="polite"></p><button class="button primary" type="submit">${label}</button></form>`
