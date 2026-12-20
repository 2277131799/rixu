import { add, button, empty, esc, field, form, heading, metric, numeric, panel, row, tabs } from './ui.js'

const types = [['expense', '支出'], ['income', '收入'], ['transfer', '转账']]
const periods = [['day', '日'], ['month', '月'], ['year', '年']]
const lines = [['income', '收入', '#168077'], ['expense', '支出', '#cc6551'], ['net', '净额', '#5669b3']]
const colors = ['#307d74', '#ac5e4d', '#657bb0', '#aa812d', '#8267a6', '#566378', '#6e8d4b', '#a86987']
const money = (n) => '¥' + (n / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const opt = (items, first = '未指定') => [['', first], ...items.map(({ id, name }) => [id, name])]
const control = (text, command, attrs = '') => button(text, command, attrs, 'compact')
const operate = (module, kind, item) => `data-module="${module}" data-kind="${kind}" data-id="${esc(item?.id)}"`
const edit = (module, kind, item) => control('编辑', 'journal-editor', operate(module, kind, item))
const del = (module, kind, item) => control('删除', 'journal-delete', operate(module, kind, item))
const dateField = (anchor) => field('date', '日期', anchor, { type: 'date' })
const anchorInput = (anchor, view) => `<input type="date" value="${anchor}" data-journal-date="${view}" aria-label="选择日期">`

function trend(series, visible) {
  const active = lines.filter(([key]) => visible.includes(key))
  const values = series.flatMap((point) => active.map(([key]) => point[key]))
  const hi = Math.max(1, ...values), lo = Math.min(0, ...values)
  const x = (i) => 48 + 624 * i / Math.max(1, series.length - 1)
  const y = (amount) => 28 + 126 * (hi - amount) / (hi - lo)
  return `<div class="chart-options">${lines.map(([key, label, color]) => `<label style="--series:${color}"><input type="checkbox" data-trend="${key}" ${visible.includes(key) ? 'checked' : ''}> ${label}</label>`).join('')}</div>
    <svg viewBox="0 0 720 185" role="img" aria-label="收支走势，可切换收入、支出与净额"><line x1="48" x2="672" y1="${y(0)}" y2="${y(0)}" stroke="#bacbd4"/>${active.map(([key, label, color]) => `<polyline points="${series.map((point, i) => `${x(i)},${y(point[key])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${series.map((point, i) => `<circle cx="${x(i)}" cy="${y(point[key])}" r="4" fill="${color}"><title>${point.label} ${label} ${money(point[key])}</title></circle>`).join('')}`).join('')}${series.map((point, i) => i % Math.ceil(series.length / 8) === 0 || i === series.length - 1 ? `<text x="${x(i)}" y="178" text-anchor="middle" font-size="12" fill="currentColor">${point.label}</text>` : '').join('')}</svg>`
}

function pie(items) {
  const total = items.reduce((sum, item) => sum + item.amount, 0)
  if (!total) return empty('本周期暂无记录')
  let offset = 0
  const stops = items.map(({ amount }, i) => {
    const start = offset
    offset += amount * 100 / total
    return `${colors[i % colors.length]} ${start}% ${offset}%`
  }).join(',')
  return `<div class="journal-pie"><div class="journal-donut" style="--pie:conic-gradient(${stops})" aria-hidden="true"></div><div>${items.map((item, i) => `<div class="pie-label"><i style="background:${colors[i % colors.length]}"></i><span>${esc(item.name)}</span><strong>${money(item.amount)}</strong><small>${(item.amount * 100 / total).toFixed(1)}%</small></div>`).join('')}</div></div>`
}

export function ledgerPage(data, finance, state, legacy) {
  const current = state.ledgerTab
  const labels = new Map(data.categories.map((item) => [item.id, item.name]))
  const accounts = new Map(data.accounts.map((item) => [item.id, item.name]))
  const launch = (label, kind) => control(label, 'journal-editor', operate('ledger', kind))
  const base = heading('财务管理', '记录收支、账户余额和每月预算。', launch('记一笔', 'entry') + launch('导入 Excel', 'statement')) +
    `<div class="journal-toolbar">${tabs([['ledger', '账本'], ['statistics', '统计'], ['accounts', '资产账户'], ['budget', '预算'], ['legacy', 'FIRE 与还款']], current, 'journal-ledger-tab')}${current === 'legacy' ? '' : anchorInput(data.anchor, 'finance')}</div>`
  if (current === 'legacy') return base + legacy({ data: finance })
  if (current === 'accounts') {
    const owed = data.accounts.filter((item) => item.liability).reduce((sum, item) => sum + item.balance, 0)
    const assets = data.accounts.filter((item) => !item.liability).reduce((sum, item) => sum + item.balance, 0)
    return base + `<div class="journal-metrics">${metric('资产余额', money(assets))}${metric('欠款余额', money(owed))}${metric('净资产', money(assets - owed))}</div>` +
      panel('资产账户', data.accounts.map((item) => row(esc(item.name), `${item.group} · ${item.type} · ${item.liability ? '欠款' : '余额'}`, `<strong>${money(item.balance)}</strong>` + edit('ledger', 'account', item) + del('ledger', 'account', item))).join('') || empty('暂无账户'), launch('添加账户', 'account'))
  }
  if (current === 'budget') return base + panel(data.anchor.slice(0, 7) + ' 月度预算', data.budgets.map((item) => {
    const remaining = item.amount - item.spent
    return row(esc(labels.get(item.category) ?? '总预算'), `已用 ${money(item.spent)} · ${remaining < 0 ? '超出 ' : '剩余 '}${money(Math.abs(remaining))}<progress aria-label="预算使用进度" value="${Math.min(item.amount, item.spent)}" max="${item.amount}"></progress>`, edit('ledger', 'budget', item))
  }).join('') || empty('本月尚未设置预算'), launch('设置预算', 'budget'))
  const period = state.ledgerPeriod
  const summary = `<div class="journal-toolbar">${tabs(periods, period, 'journal-period')}</div><div class="journal-metrics">${lines.map(([key, label]) => metric(label, money(data.totals[key]))).join('')}</div>`
  if (current === 'statistics') return base + summary + panel(period === 'day' ? '截至所选日期的 7 天走势' : '本周期走势', trend(data.series, state.ledgerLines), '', 'journal-trend') +
    `<div class="journal-columns">${panel('收入构成', pie(data.breakdown.income))}${panel('支出构成', pie(data.breakdown.expense))}</div>` + panel('与上期对比', `<div class="journal-comparison">${data.comparisons.map((item) => `<div><h3>${{ week: '周', month: '月', year: '年' }[item.period]}对比</h3>${lines.map(([key, label]) => `<div><strong>${label}</strong><span>${money(item.current[key])}</span><small>上期 ${money(item.previous[key])}</small></div>`).join('')}</div>`).join('')}</div>`)
  return base + summary + panel('账本流水', data.entries.map((item) => row(esc(item.note || labels.get(item.category) || types.find(([key]) => key === item.type)[1]), `${item.date} · ${esc(labels.get(item.category) ?? (item.type === 'transfer' ? '转账' : '未分类'))}${item.account ? ' · ' + esc(accounts.get(item.account)) : ''}${item.to ? ' → ' + esc(accounts.get(item.to)) : ''}`, `<strong class="money-${item.type}">${item.type === 'income' ? '+' : item.type === 'expense' ? '−' : ''}${money(item.amount)}</strong>` + edit('ledger', 'entry', item) + del('ledger', 'entry', item))).join('') || empty('本周期暂无账单'), launch('分类管理', 'categories'))
}

export function ledgerEditor(data, kind, id, android = false) {
  const account = data.accounts.find((item) => item.id === id)
  const entry = data.entries.find((item) => item.id === id)
  const category = data.categories.find((item) => item.id === id)
  const budget = data.budgets.find((item) => item.id === id)
  const select = (name, label, value, options) => field(name, label, value, { options })
  if (kind === 'account') return [account ? '编辑账户' : '添加账户', form('ledger', kind, field('name', '账户名称', account?.name) + select('group', '账户组', account?.group ?? '资金', Object.keys(data.accountTypes).map((group) => [group, group])) + select('type', '账户类型', account?.type, data.accountTypes[account?.group ?? '资金'].map((type) => [type, type])) + numeric('opening', '初始余额或欠款（元）', (account?.opening ?? 0) / 100, -1000000000, 1000000000, .01), '保存', id)]
  if (kind === 'entry') return [entry ? '编辑流水' : '记一笔', form('ledger', kind, select('type', '收支类型', entry?.type ?? 'expense', types) + numeric('amount', '金额（元）', entry ? entry.amount / 100 : '', .01, 1000000000, .01) + dateField(entry?.date ?? data.anchor) + select('category', '分类', entry?.category, opt(data.categories.filter((item) => item.type === (entry?.type ?? 'expense')), '未分类')) + select('account', '账户', entry?.account, opt(data.accounts)) + select('to', '转入账户', entry?.to, opt(data.accounts)) + field('note', '说明', entry?.note, { optional: true }), '保存', id)]
  if (kind === 'category') return ['编辑分类', form('ledger', kind, select('type', '收支类型', category?.type ?? 'expense', types.slice(0, 2)) + field('name', '分类名称', category?.name), '保存', id)]
  if (kind === 'categories') return ['分类管理', `<div class="journal-scroll">${data.categories.map((item) => row(esc(item.name), item.type === 'income' ? '收入' : '支出', edit('ledger', 'category', item) + del('ledger', 'category', item))).join('')}</div>` + control('新增分类', 'journal-editor', operate('ledger', 'category'))]
  if (kind === 'budget') return ['设置月预算', form('ledger', kind, field('month', '月份', budget?.month ?? data.anchor.slice(0, 7), { type: 'month' }) + select('category', '范围', budget?.category, opt(data.categories.filter((item) => item.type === 'expense'), '总预算')) + numeric('amount', '预算（元，填 0 删除）', (budget?.amount ?? 0) / 100, 0, 1000000000, .01), '保存', id)]
  return ['导入 Excel 账单', `<form class="form" id="statement-file"><div class="fields">${field('file', '账单（.xlsx，最多 4 MB）', '', { type: 'file', attrs: 'accept=".xlsx"' })}${field('useModel', android ? '向外部模型发送必要的说明以辅助分类' : '用本地模型补充分类', false, { type: 'checkbox' })}</div><p class="muted">表头包含日期和金额。可选列为收支、分类、说明。无收支列时，负数为支出、正数为收入。</p><p class="form-error" role="status"></p><button class="button primary" type="submit">解析并预览</button></form>`]
}

export function statementPreview(result, data) {
  const items = result.entries.map((item) => `<tr><td>${item.date}</td><td>${item.type === 'income' ? '收入' : '支出'}</td><td>${money(Math.round(item.amount * 100))}</td><td>${esc(item.note)}</td><td><select aria-label="分类">${opt(data.categories.filter((category) => category.type === item.type), '未分类').map(([key, label]) => `<option value="${esc(key)}" ${key === item.category ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></td></tr>`).join('')
  return `<form class="form" id="statement-confirm"><p>可导入 ${result.entries.length} 条，本地模型补充 ${result.classified} 条。</p>${result.modelError ? `<p class="muted">${esc(result.modelError)}</p>` : ''}${result.rejected.length ? `<details><summary>查看跳过的行</summary>${result.rejected.map((item) => `<div>${esc(item)}</div>`).join('')}</details>` : ''}<div class="journal-scroll"><table class="journal-table"><thead><tr><th>日期</th><th>收支</th><th>金额</th><th>说明</th><th>分类</th></tr></thead><tbody>${items}</tbody></table></div>${field('account', '入账账户', '', { options: opt(data.accounts) })}<p class="form-error" role="status"></p><button class="button primary" type="submit">确认导入</button></form>`
}

const quantityLabels = { g: '克', ml: '毫升', min: '分钟', portion: '份' }
const catalogLabels = { foods: '食物', sports: '运动', presets: '饮食套餐' }
const measurementKeys = ['weight', 'height', 'circumference']
const imageThumb = (item) => item.image ? `<img class="journal-thumb" src="${esc(item.image)}" alt="">` : Number.isInteger(item.index) ? `<span class="journal-thumb food-thumb" style="--x:${item.index % 4 * 100 / 3}%;--y:${Math.floor(item.index / 4) * 100 / 3}%" aria-hidden="true">${['🍚','🌽','🥟','🥣','🍞','🍠','🥣','🥔','🥟','🍜','🍠','🥚','🥛','🍎','🍗','🥦'][item.index]}</span>` : `<span class="journal-thumb catalog-symbol" aria-hidden="true">${item.unit === 'min' ? '◠' : '◉'}</span>`
const rateLabel = (item) => `${item.rate} 千卡 / ${item.unit === 'min' ? '60 分钟' : item.unit === 'portion' ? '份' : '100 ' + quantityLabels[item.unit]}`

export function healthPage(data) {
  const launch = (text, kind) => control(text, 'journal-editor', operate('health', kind))
  const log = (kind, meal = '') => control(kind === 'sports' ? '记运动' : '添加', 'journal-catalog', `data-kind="${kind}" data-meal="${meal}"`)
  const records = (entries) => entries.slice().reverse().map((item) => row(esc(item.name || (item.type === 'exercise' ? '运动' : '饮食')), item.quantity ? `${Math.round(item.quantity * 1000) / 1000} ${quantityLabels[item.unit]}` : item.date, `<strong>${item.amount} 千卡</strong>` + del('health', 'entry', item))).join('') || empty('暂无记录')
  const target = data.estimate?.target
  const next = target == null ? '—' : target - data.intake + data.exercise
  return heading('健康', '记录饮食、运动与身体测量。', add(data.profile ? '调整健康目标' : '设置健康目标', 'health', 'data-kind="profile"')) +
    `<div class="journal-toolbar">${anchorInput(data.anchor, 'health')}${launch('手动记热量', 'manual')}</div><div class="journal-metrics health-metrics">${metric('已摄入', data.intake, '千卡')}${metric('运动消耗', data.exercise, '千卡')}${metric('剩余摄入预算', next, target == null ? '' : '千卡', target == null ? '设置健康目标后计算' : '日目标 ' + target + ' 千卡')}${metric('体重', data.weight ?? '—', data.weight == null ? '' : 'kg', data.profile ? '目标 ' + data.profile.target + ' kg' : '')}</div>` +
    `<div class="journal-columns">${data.meals.map((meal) => panel(meal, records(data.todayEntries.filter((item) => item.type === 'intake' && item.meal === meal)), log('foods', meal))).join('')}</div>` +
    (data.todayEntries.some((item) => item.type === 'intake' && !item.meal) ? panel('未分餐次的饮食', records(data.todayEntries.filter((item) => item.type === 'intake' && !item.meal))) : '') +
    panel('运动', records(data.todayEntries.filter((item) => item.type === 'exercise')), log('sports')) + panel('身体测量',
      data.history.filter((item) => item.date <= data.anchor).slice(0, 40).map((item) => row(esc(item.part || data.measurements[item.kind][0]), item.date, `<strong>${item.value} ${data.measurements[item.kind][1]}</strong>` + edit('health', item.kind, item) + del('health', 'measurement', item))).join('') || empty(data.height == null ? '暂无测量记录' : `档案身高 ${data.height} cm`), measurementKeys.map((key) => launch('记' + data.measurements[key][0], key)).join(''))
}

export function catalogList(data, { kind, meal, tab, search }) {
  const preset = tab === 'presets'
  const source = preset ? 'presets' : kind
  const items = data[source].filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()))
    .filter((item) => tab === 'recent' ? item.uses > 0 : tab === 'custom' ? !/^(food|sport)-\d+$/.test(item.id) : true)
  if (tab === 'recent') items.sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, 'zh-CN'))
  return items.map((item) => {
    const attrs = `${operate('health', source, item)} data-meal="${meal}"`
    const density = source === 'foods' ? item.rate <= 150 ? 'low' : item.rate < 300 ? 'medium' : 'high' : ''
    const custom = !/^(food|sport)-\d+$/.test(item.id)
    const addItem = control(preset ? '记 1 份' : '选用', preset ? 'journal-portion' : 'journal-pick', attrs)
    return `<div class="catalog-row">${imageThumb(item)}<div><strong>${esc(item.name)}</strong><small>${rateLabel(item)}${tab === 'recent' ? ` · 已用 ${item.uses} 次` : ''}</small></div>${density ? `<i class="food-density ${density}" title="${{ low: '低', medium: '中', high: '高' }[density]}热量密度"></i>` : ''}<div class="row-actions">${addItem}${preset ? control('选份数', 'journal-pick', attrs) : ''}${custom ? control('编辑', 'journal-custom', attrs) + control('删除', 'journal-delete', attrs) : ''}</div></div>`
  }).join('') || empty(tab === 'recent' ? '还没有使用记录' : '没有找到项目')
}

export function catalogEditor(data, ctx) {
  const source = ctx.tab === 'presets' ? 'presets' : ctx.kind
  return [ctx.kind === 'sports' ? '添加运动' : '添加' + ctx.meal, `<div class="journal-toolbar">${tabs([['all', '全部'], ['recent', '最近'], ...(ctx.kind === 'foods' ? [['presets', '套餐']] : []), ['custom', '自定义']], ctx.tab, 'journal-catalog-tab')}${control('新建' + catalogLabels[source], 'journal-custom', operate('health', source))}</div><input class="catalog-search" type="search" value="${esc(ctx.search)}" placeholder="搜索${catalogLabels[source]}" aria-label="搜索${catalogLabels[source]}"><div class="journal-scroll catalog-items">${catalogList(data, ctx)}</div>`]
}

export function healthEditor(data, kind, id, meal = '') {
  const selected = data.history.find((item) => item.id === id)
  if (measurementKeys.includes(kind)) {
    const [label, unit, min, max] = data.measurements[kind]
    return ['记录' + label, form('health', 'measurement', `<input type="hidden" name="kind" value="${kind}">` + dateField(selected?.date ?? data.anchor) + numeric('value', `${label}（${unit}）`, selected?.value ?? '', min, max, .1) + (kind === 'circumference' ? field('part', '部位', selected?.part, { attrs: 'placeholder="如腰围、胸围、臀围"' }) : ''), '保存', id)]
  }
  return ['手动记热量', form('health', 'record', dateField(data.anchor) + field('type', '类型', 'intake', { options: [['intake', '饮食'], ['exercise', '运动']] }) + field('meal', '餐次', meal, { options: [['', '未指定'], ...data.meals.map((item) => [item, item])] }) + field('name', '名称', '', { optional: true }) + numeric('amount', '热量（千卡）', '', 1, 15000), '保存')]
}

export function catalogItemEditor(data, kind, id) {
  const item = data[kind].find((item) => item.id === id)
  const units = kind === 'foods' ? field('unit', '参考份量', item?.unit ?? 'g', { options: [['g', '每 100 克'], ['ml', '每 100 毫升']] }) : ''
  const image = kind === 'sports' ? '' : field('image', '配图（可选，最大 250 KB）', '', { type: 'file', optional: true, attrs: 'accept="image/png,image/jpeg,image/webp"' }) + (item?.image ? field('removeImage', '移除原图', false, { type: 'checkbox' }) : '')
  return [(item ? '编辑' : '新建') + catalogLabels[kind], form('health', 'catalog-item', `<input type="hidden" name="kind" value="${kind}">` + field('name', '名称', item?.name) + units + numeric('rate', kind === 'foods' ? '参考热量（千卡）' : kind === 'sports' ? '每 60 分钟消耗（千卡）' : '每份热量（千卡）', item?.rate ?? '', 0, 15000, .01) + image, '保存', id)]
}

export function quantityEditor(data, kind, id, meal) {
  const item = data[kind].find((item) => item.id === id)
  const units = item.unit === 'ml' ? field('quantityUnit', '单位', 'ml', { options: [['ml', '毫升'], ['l', '升']] }) : ''
  const initial = { g: 100, ml: 100, min: 30, portion: 1 }[item.unit]
  const fields = `<input type="hidden" name="kind" value="${kind}"><input type="hidden" name="item" value="${esc(id)}"><input type="hidden" name="meal" value="${esc(meal)}">` + dateField(data.anchor) + numeric('quantity', item.unit === 'ml' ? '饮用量' : `份量（${quantityLabels[item.unit]}）`, initial, .001, item.unit === 'min' ? 1440 : 10000, .001) + units + `<output class="food-preview" data-rate="${item.rate}" data-unit="${item.unit}"></output>`
  return [esc(item.name), form('health', 'catalog-record', fields, '记录')]
}

export function updateEnergy(node) {
  const preview = node?.querySelector('.food-preview')
  if (!preview) return
  const value = node.elements.quantity.valueAsNumber
  const scale = node.elements.quantityUnit?.value === 'l' ? 1000 : 1
  const result = Math.round(value * scale * Number(preview.dataset.rate) / ({ min: 60, portion: 1 }[preview.dataset.unit] ?? 100))
  preview.textContent = Number.isFinite(result) ? `预计 ${result} 千卡` : ''
}
