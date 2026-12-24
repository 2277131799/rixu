import { add, badge, button, dateLabel, duration, empty, esc, field, form, go, heading, ico, metric, money, numeric, panel, quadNotes, quadrants, recordButtons, row, shift, stamp, tabs } from './ui.js'
import { planner } from './planner.js'
import { apps, find, friends, goals, mine, moments } from './modules.js'

const statuses = { open: '待处理', done: '已完成', canceled: '已取消' }
const periods = [['day', '日'], ['week', '周'], ['month', '月'], ['year', '年']]
const colors = ['#2866a6', '#5aa5e3', '#aacded', '#397dba', '#c0e3f6', '#7ea6c7', '#314d78']
const idAttr = (item, module) => `data-id="${item.id}"${module ? ` data-module="${module}"` : ''}`
const taskButton = (item) => `<button type="button" class="task-item q${item.quadrant}" data-action="task" ${idAttr(item)} data-task-id="${item.id}" data-open="${item.status === 'open'}" data-status="${item.status}"><span class="task-mark" aria-hidden="true">${item.status === 'done' ? '✓' : item.status === 'canceled' ? '−' : ''}</span><span class="task-text"><strong>${esc(item.title)}</strong><small>${item.date} ${item.time || '全天'} · ${esc(item.category)}${item.status === 'open' ? '' : ' · ' + statuses[item.status]}</small></span><span class="task-arrow" aria-hidden="true">›</span></button>`
export const taskCollection = (items, label = '暂无事项') => items.length ? items.map(taskButton).join('') : empty(label)

function home({ data, today, stats, config }) {
  const focus = stats.focus
  const sleep = stats.sleep
  const habitCount = stats.habits.reduce((sum, item) => sum + (item.counts[today] ?? 0), 0)
  const progress = data.pending.length + data.done.length
  const countdown = !focus.timer ? '现在开始' : focus.timer.status === 'choice' ? '等待选择' : focus.timer.status === 'paused' ? '已暂停' : '进行中'
  return `<section class="hero">
    <div class="hero-art" aria-hidden="true"><i></i><i></i><i></i><img src="mark.svg" alt=""><span class="orbit-point"></span></div>
    <div class="hero-copy"><div class="hero-date"><i></i> ${esc(dateLabel(today))}</div><h1>今日总览</h1>
      <p>${data.pending.length ? '今天还有 ' + data.pending.length + ' 项待办，已完成 ' + data.done.length + ' 项。' : data.done.length ? '今天已完成 ' + data.done.length + ' 项，待办清单已清空。' : '今天还没有安排。先记下一件要做的事。'}</p>
      <div class="hero-actions">${add('新建事项', 'tasks')}${config.enabled ? button(ico('habits') + '唤起秘书', 'secretary', '', 'hero-secondary') : ''}</div>
    </div>
  </section>
  <div class="metrics home-metrics">
    ${metric('今日任务进度', data.done.length + ' / ' + progress, '项', '按今日已完成和待办统计')}
    ${metric('今日专注', focus.minutes, '分钟', '番茄钟 · ' + countdown)}
    ${metric('今日习惯打卡', habitCount, '次', '已建立 ' + stats.habits.length + ' 个习惯')}
    ${metric('本周平均睡眠', sleep.nights ? duration(sleep.average) : '—', '', sleep.nights ? '已记录 ' + sleep.nights + ' 晚' : '本周暂无记录')}
  </div>
  <div class="two-col overview-panels">
    ${panel('今日待办', data.pending.length ? taskCollection(data.pending.slice(0, 6)) : `<div class="dashboard-empty"><span>${ico('tasks')}</span><strong>今日清单是空的</strong><p>新增带日期的事项后，它会显示在清单和日程里。</p>${button(ico('plus') + '添加第一项', 'new', 'data-module="tasks"', 'soft')}</div>`, go('查看清单', 'tasks'))}
    ${panel('快捷操作', `<div class="shortcuts">
      ${[
        ['focus', '开始专注', '打开番茄钟'],
        ['notes', '写备忘录', '记录想法或今日复盘'],
        ['habits', '习惯打卡', '查看今天的打卡次数'],
        ['sleep', '记录睡眠', '开始或结束睡眠计时'],
      ].map(([view, label, sub]) => `<button type="button" class="shortcut" data-view="${view}"><span class="shortcut-icon icon-${view}">${ico(view)}</span><span><strong>${label}</strong><small>${sub}</small></span>${ico('arrow')}</button>`).join('')}
    </div>`)}
  </div>`
}
function tasks({ data, mode, category, taskStatus }) {
  const items = data.tasks.filter((item) => (category === '*' || item.category === category) && (taskStatus === 'all' || item.status === taskStatus))
  const showAdd = taskStatus === 'open' || taskStatus === 'all'
  const card = (title, rows, key, group) => `<section class="task-card panel" ${group === 'quadrant' ? `data-quadrant="${key}"` : ''}>
    <header class="task-card-head"><div><h2>${esc(title)}</h2>${group === 'quadrant' ? `<small>${quadNotes[key]}</small>` : ''}</div>
    <span class="quad-count">${rows.length}</span>${showAdd ? button(ico('plus'), 'new',
      `data-module="tasks" ${group === 'quadrant' ? `data-quadrant="${key}"` : `data-category="${esc(key)}"`} aria-label="在${esc(title)}添加事项"`, 'subtle card-add') : ''}</header>
    <div class="card-scroll" tabindex="0" aria-label="${esc(title)}事项">${taskCollection(rows)}</div></section>`
  const content = mode === 'list'
    ? (category === '*' ? data.categories : [category]).map((name) => card(name, items.filter((item) => item.category === name), name, 'category'))
    : quadrants.map((name, index) => card(name, items.filter((item) => item.quadrant === index), index, 'quadrant'))
  return heading('四象限清单', mode === 'list' ? '左右滑动切换分类，卡片内可上下滑动。' : '卡片内可上下滑动。长按待办可拖到其他象限。', add('新建事项', 'tasks')) +
    `<div class="toolbar"><div class="filters"><label class="inline-select">分类 <select id="task-category"><option value="*">全部分类</option>${data.categories.map((c) => `<option value="${esc(c)}" ${category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    ${button('+ 分类', 'new', 'data-module="tasks" data-kind="category"', 'soft')}
    ${tabs([['open', '待处理'], ['done', '已完成'], ['canceled', '已取消'], ['all', '全部']], taskStatus, 'task-status')}</div>
    ${tabs([['list', ico('list') + ' 列表'], ['cards', ico('grid') + ' 四象限']], mode, 'task-mode')}</div>
    <div class="task-board ${mode === 'list' ? 'lane-board' : 'quadrant-board'}">${content.join('')}</div>`
}
function schedule({ data, today, offset }) {
  const dates = Array.from({ length: 15 }, (_, i) => shift(today, i - 7))
  return heading('日程', '左右滑动翻看前后七天，上下滑动查看当天事项。', button(ico('plus') + '添加日程', 'schedule-add', '', 'primary')) +
    `<div class="calendar-nav"><button type="button" class="button" data-action="step-date" data-value="-1" aria-label="前一天" ${offset === -7 ? 'disabled' : ''}>‹</button>
    <div class="day-strip" id="day-strip" aria-label="前后七天">${dates.map((d, i) => {
      return `<button type="button" data-action="offset" data-value="${i - 7}" aria-pressed="${i - 7 === offset}"><small>${i === 7 ? '今天' : new Date(d + 'T12:00:00').toLocaleDateString('zh-CN', { weekday: 'short' })}</small><strong>${d.slice(8)}</strong><small>${d.slice(5, 7)}月</small></button>`
    }).join('')}</div>
    <button type="button" class="button" data-action="step-date" data-value="1" aria-label="后一天" ${offset === 7 ? 'disabled' : ''}>›</button></div>
    <div id="schedule-list" class="schedule-deck" role="region" aria-label="可用方向键切换的日程卡片" tabindex="0">${dates.map((date, i) => {
      const relative = i - 7
      const slot = relative - offset
      const items = data.tasks.filter((item) => item.date === date && item.status !== 'canceled')
      return `<article class="schedule-card panel" data-day-offset="${relative}" data-slot="${slot}" style="--slot:${slot};--distance:${Math.abs(slot)};--layer:${8 - Math.abs(slot)}" ${slot ? 'aria-hidden="true"' : ''}>
        <header class="schedule-card-head"><div>${relative === 0 ? badge('今天') : ''}<h2>${esc(dateLabel(date))}</h2></div><span>${items.length} 项</span></header>
        <div class="card-scroll" tabindex="0" ${slot ? 'inert' : ''}>${taskCollection(items, '当天暂无安排')}</div></article>`
    }).join('')}</div>
    <div class="schedule-footer">${button('回到今天', 'offset', 'data-value="0"', 'soft')}</div>`
}
function notes({ data, noteType }) {
  const selected = data.notes.filter((item) => noteType === '*' || noteType === item.type)
  return heading('备忘录', '按类型记录、整理和修改内容。', button('+ 类型', 'new', 'data-module="notes" data-kind="type"') + add('新建备忘录', 'notes')) +
    `<div class="toolbar">${tabs([['*', '全部'], ...data.types.map((type) => [type, esc(type)])], noteType, 'note-type')}</div><div class="tile-grid">${selected.map((item) =>
      `<article class="panel note-card"><div>${badge(esc(item.type), 'green')}<h2>${esc(item.title)}</h2><p>${esc(item.body)}</p></div><footer><small>${stamp(item.updatedAt)}</small><div>${recordButtons('notes', item.id)}</div></footer></article>`
    ).join('')}</div>${!selected.length ? empty('暂无备忘录', '点击「新建备忘录」开始记录。') : ''}`
}
export function focusChoices(timer) {
  const attrs = `data-session="${timer.id}" data-round="${timer.round}" data-phase="${timer.phase}"`
  const rest = timer.phase === 'focus' && timer.rest > 0
  const next = timer.round < timer.rounds
  return `<div class="actions">
    ${button(rest ? '休息 ' + timer.rest + ' 分钟' : '休息', 'focus-choice', attrs + ' data-command="rest"' + (rest ? '' : ' disabled'), 'soft')}
    ${button('继续', 'focus-choice', attrs + ' data-command="next"' + (next ? '' : ' disabled'), 'primary')}
    ${button('结束', 'focus-choice', attrs + ' data-command="end"')}</div>`
}
function focus({ data, focusPeriod }) {
  const { timer, breakdown } = data
  let edge = 0
  const gradient = breakdown.map((item, i) => {
    const start = edge
    edge += item.share * 100
    return colors[i % colors.length] + ' ' + start + '% ' + edge + '%'
  }).join(',')
  const chart = `<div class="pie-wrap"><div class="pie" role="img" aria-label="专注任务时长扇形图" ${gradient ? `style="background:conic-gradient(${gradient})"` : ''}><span><strong>${data.minutes}</strong><small>分钟</small></span></div>
    <div class="legend">${breakdown.length ? breakdown.map((item, i) => `<div><i style="background:${colors[i % colors.length]}"></i><span>${esc(item.task)}</span><strong>${item.minutes} 分</strong></div>`).join('') : '<p class="muted">此周期暂无专注记录</p>'}</div></div>`
  const timerView = timer ? `<div class="timer"><div>${badge(timer.status === 'choice' ? '等待选择' : timer.status === 'paused' ? '已暂停' : timer.phase === 'rest' ? '休息中' : '专注中')}<h3>${esc(timer.task)}</h3><p>第 ${timer.round} / ${timer.rounds} 轮</p></div>
    ${timer.status === 'choice' ? focusChoices(timer) : `<strong id="countdown">--:--</strong><div class="actions">${timer.status === 'paused' ? button('恢复计时', 'direct', 'data-module="focus" data-command="resume"', 'primary') : button('暂停', 'new', 'data-module="focus" data-kind="pause"')}${button('结束', 'direct', 'data-module="focus" data-command="end"')}</div>`}
    ${timer.pauses.length ? `<p class="muted">最近暂停理由：${esc(timer.pauses.at(-1).reason)}</p>` : ''}</div>` : form('focus', 'start', field('task', '专注任务') + numeric('minutes', '专注分钟', 25, 1, 240) + numeric('rounds', '番茄轮数', 4, 1, 32) + numeric('rest', '休息分钟', 5, 0, 120), '开始专注')
  const prior = { day: '昨日', week: '上周', month: '上月', year: '去年' }[focusPeriod]
  const delta = (amount) => amount === 0 ? '持平' : (amount > 0 ? '增加 ' : '减少 ') + Math.abs(amount) + ' 分钟'
  return heading('番茄钟', '设置专注轮次和休息时长，查看专注时间分布。') +
    `<div class="two-col">${panel('专注计时', timerView)}${panel('专注任务构成', chart, tabs(periods, focusPeriod, 'focus-period'))}</div>
    <div class="metrics three">${metric('总专注时长', data.minutes, '分钟', '较' + prior + ' ' + delta(data.change))}${metric('平均日专注', data.average, '分钟', '较' + prior + '日均 ' + delta(data.averageChange))}${metric(prior + '总时长', data.previousMinutes, '分钟', data.start + ' 起按自然周期统计')}</div>`
}
function holidays({ data }) {
  const sorted = [...data].sort((a, b) => Number(a.remaining < 0) - Number(b.remaining < 0) || a.next.localeCompare(b.next))
  return heading('节日提醒', '创建自定义节日，并在这里查看已进入提醒期的节日。', add('新建节日', 'holidays')) +
    panel('节日列表', sorted.map((item) => row(esc(item.name), item.next + ' · ' + (item.yearly ? '每年' : '单次') + ' · 提前 ' + item.advance + ' 天',
      (item.remind ? badge(item.remaining ? '还有 ' + item.remaining + ' 天' : '今天', 'warm') : item.remaining < 0 ? badge('已过去') : '') + recordButtons('holidays', item.id))).join('') || empty('暂无节日'))
}
function habits({ data, today }) {
  return heading('习惯打卡', '每点击一次气泡，今天的打卡次数就增加一次。', add('新建习惯', 'habits')) +
    `<div class="tile-grid">${data.map((item) => {
      const count = item.counts[today] ?? 0
      return `<article class="panel habit-card"><button type="button" class="bubble" data-action="direct" data-module="habits" data-command="check" ${idAttr(item)} aria-label="打卡 ${esc(item.name)}">${item.image ? `<img src="${esc(item.image)}" alt="">` : esc(item.emoji)}</button>
      <h2>${esc(item.name)}</h2><p>今日 <strong>${count}</strong> 次 · 累计 ${Object.values(item.counts).reduce((a, b) => a + b, 0)} 次</p><div class="actions centered">${count ? button('撤销一次', 'direct', `data-module="habits" data-command="undo" ${idAttr(item)}`, 'compact subtle') : ''}${recordButtons('habits', item.id)}</div></article>`
    }).join('')}</div>${data.length ? '' : empty('暂无习惯', '可自选图片或符号作为气泡。')}`
}
function health({ data, today }) {
  const { profile, estimate, intake, exercise, net } = data
  const entry = (type, name) => add(name, 'health', `data-kind="${type}"`)
  return heading('健康', '查看体重目标和热量收支。', button(profile ? '调整体重目标' : '设置体重目标', 'new', 'data-module="health" data-kind="profile"', 'primary')) +
    `<div class="metrics">${metric('体重目标', profile ? profile.weight + ' → ' + profile.target : '—', profile ? 'kg' : '')}${metric('日摄入估算目标', estimate ? estimate.target : '—', '千卡', estimate ? '估算维持 ' + estimate.maintenance + ' 千卡' : '需填写基础信息')}${metric('今日已摄入', intake, '千卡')}${metric('今日运动消耗', exercise, '千卡', profile?.exerciseGoal ? '目标 ' + profile.exerciseGoal + ' 千卡' : '')}</div>
    ${panel('热量记录', data.entries.slice().reverse().map((item) => row(esc(item.name || (item.type === 'intake' ? '饮食摄入' : '运动消耗')), item.date + ' · ' + (item.type === 'intake' ? '摄入' : '运动'), badge(item.amount + ' 千卡', 'green') + recordButtons('health', item.id, false))).join('') || empty('暂无热量记录'),
      `<div class="actions">${entry('intake', '记摄入')}${entry('exercise', '记运动')}</div>`)}
    <p class="footnote">${today} 净摄入 ${net} 千卡（摄入减运动消耗）。热量目标为成人估算值。</p>`
}
function finance({ data }) {
  const { plan, results } = data
  return heading('财务管理', '估算 FIRE 目标所需收入，查看每月还款日。') +
    `<div class="two-col">${panel('FIRE 测算', (results ? `<div class="fire-result"><small>所需月均净收入</small><strong>${money(results.income)}</strong><p>目标年龄 ${results.targetAge} 岁 · 目标本金 ${money(results.target)} · 月均储蓄 ${money(results.saving)}</p></div>` : '') +
      form('finance', 'plan', numeric('years', '从起薪到 FIRE 的年限', plan?.years ?? 20, 1, 75) + numeric('spend', '预计月开支（元）', plan?.spend ?? 6000, 1, 10000000, 0.01) + numeric('age', '正式领取薪水年龄', plan?.age ?? 22, 14, 85) + numeric('assets', '现有本金（元）', plan?.assets ?? 0, 0, 1000000000, 0.01) + numeric('withdrawal', '退休年提取率（%）', plan?.withdrawal ?? 4, 1, 20, 0.1), '保存并计算') + '<p class="footnote">假设工作期与退休期月开支一致、储蓄期零投资收益和零通胀。</p>')}
    ${panel('每月还款提醒', data.reminders.map((item) => row(esc(item.name), '每月 ' + item.dueDay + ' 日 · 下次 ' + item.next + ' · 提前 ' + item.advance + ' 天', (item.remind ? badge('提醒期内', 'warm') : '') + recordButtons('finance', item.id))).join('') || empty('暂无还款提醒'), add('新建提醒', 'finance'))}</div>`
}
function sleep({ data, sleepPeriod }) {
  const max = Math.max(480, ...data.bars.map((item) => item.minutes))
  const chart = `<div class="bar-chart" role="group" aria-label="睡眠时长柱形图">${data.bars.map((bar, index) => `<div class="bar-cell" title="${bar.label} · ${bar.recorded ? duration(bar.minutes) : '未记录'}"><div class="bar-column"><i class="${bar.recorded ? '' : 'missing'}" style="height:${Math.max(bar.recorded ? 2 : 0, bar.minutes / max * 100)}%"></i></div><small>${sleepPeriod !== 'month' || index % 4 === 0 ? bar.label : ''}</small></div>`).join('')}</div>`
  return heading('睡眠记录', '睡前开始计时，起床后结束。睡眠按结束当天计入统计。',
    button(data.active !== null ? '结束睡眠' : '开始睡眠', 'direct', `data-module="sleep" data-command="${data.active !== null ? 'end' : 'start'}"`, 'primary') + button('异常规则', 'new', 'data-module="sleep" data-kind="settings"')) +
    (data.active !== null ? `<div class="notice">睡眠记录进行中 · 开始于 ${stamp(data.active)}</div>` : '') +
    `<div class="metrics three">${metric('平均睡眠', data.nights ? duration(data.average) : '—')}${metric('已记录', data.nights, '晚')}${metric('异常记录', data.anomalies, '次')}</div>
    ${panel('睡眠时长', chart + `<p class="footnote">统计已记录的日期。年视图的每根柱为当月平均值。入睡判定以中午为一天的分界。</p>`, tabs(periods.slice(1), sleepPeriod, 'sleep-period'))}
    ${panel('本期记录', data.entries.map((item) => row(duration(item.minutes), stamp(item.start) + ' → ' + stamp(item.end), item.flags.map((flag) => badge(flag, 'warm')).join('') + recordButtons('sleep', item.id, false))).join('') || empty('此周期暂无睡眠记录'))}`
}
function cycle({ data }) {
  const { next, remaining, predictedEnd, settings } = data
  return heading('生理期', '记录经期起止、症状和下一次预计日期。', button('周期设置', 'new', 'data-module="cycle" data-kind="settings"') + add('记录经期', 'cycle')) +
    `<div class="metrics three">${metric('预计下次开始', next || '—', '', next ? '预计结束 ' + predictedEnd : '记录起始日后可生成预测')}${metric('距预计开始', remaining === null ? '—' : remaining < 0 ? '已过 ' + Math.abs(remaining) : remaining, '天', data.remind ? '请查看周期记录' : '')}${metric('设定周期', settings.length, '天', '持续 ' + settings.duration + ' 天 · 提前提醒 ' + settings.advance + ' 天')}</div>
    ${panel('经期记录', data.entries.map((item) => row(item.start + ' 至 ' + (item.end || '记录中'), esc(item.symptoms || '暂无症状备注'), recordButtons('cycle', item.id))).join('') || empty('暂无经期记录'))}`
}
function settings({ config }) {
  const custom = config.templates.custom ?? config.templates.concise
  const model = config.localModel ?? config.model
  const speech = config.voiceService
  return heading('秘书设置', '') +
    panel('呈报偏好', `<form class="form" data-form="settings"><div class="fields">
      ${field('persona', '问候风格', config.persona, { options: [['professional', '专业'], ['enthusiastic', '热情'], ['practical', '务实']] })}
      ${field('enabled', '开启秘书模式', config.enabled, { type: 'checkbox' })}${field('voice', '秘书语音常开（Serena）', config.voice, { type: 'checkbox' })}
      ${field('evening', '晚间简报时间', config.evening, { type: 'time' })}${field('template', '秘书文案模板', config.template, { options: [['concise', '干练'], ['formal', '正式'], ['custom', '自定义']] })}
      <div id="custom-templates" class="template-fields" ${config.template === 'custom' ? '' : 'hidden'}>${[['morning', '晨间开头'], ['evening', '晚间开头'], ['query', '查询回复开头'], ['success', '操作成功回复']].map(([key, label]) => field('copy-' + key, label, custom[key], { optional: true, attrs: 'maxlength="200"' })).join('')}</div></div>
      ${config.android ? '' : `<section class="model-settings"><h3>本地推理模型</h3>
      <div class="fields">
        ${field('modelEnabled', '使用本地模型生成提醒和解析指令', model.enabled, { type: 'checkbox' })}
        ${field('modelProtocol', '服务协议', model.protocol, { options: [['ollama', 'Ollama'], ['compatible', 'OpenAI 兼容（如 LM Studio）']] })}
        ${field('modelAddress', '本机服务地址', model.address, { optional: true, attrs: 'maxlength="160"' })}
        ${field('modelName', '模型标识', model.name, { optional: true, attrs: 'maxlength="150"' })}
        <label class="field" id="model-list-field" hidden><span>服务可用模型</span><select id="model-list-picker"></select></label>
        <div id="model-autostart" ${model.protocol === 'compatible' ? '' : 'hidden'}>${field('modelAutoStart', '按需启动 LM Studio 并加载模型', model.autoStart, { type: 'checkbox' })}</div>
      </div><div class="actions">${button('获取模型列表', 'model-list')}${button('测试连接', 'model-test')}<p id="model-test-result" role="status"></p></div></section>`}
      ${config.voice && !config.voiceAvailable ? `<p class="muted">${config.android ? '请在下方连接百炼语音以启用 Serena。' : '当前安装缺少 Serena 离线语音包。'}</p>` : ''}
      <p class="form-error" aria-live="polite"></p><button type="submit" class="button primary">保存设置</button></form>`, '', 'settings-panel') +
    (config.cloud ? panel('外部大模型', `<form class="form" data-form="cloud-model"><div class="fields">
      ${field('provider', '模型服务', config.cloud.provider, { options: config.cloud.options })}
      ${field('apiKey', 'API 密钥', '', { type: 'password', optional: true, attrs: 'autocomplete="off" maxlength="512"' })}</div>
      <p class="muted">${config.cloud.configured ? '已接入 ' + esc(config.cloud.options.find(([id]) => id === config.cloud.active)?.[1] ?? '') + '。' : ''}先为服务分别保存密钥，再选择自动连接。密钥只发送到所属服务。</p>
      <div class="actions"><button type="submit" value="connect" class="button primary">连接</button>${config.cloud.configured ? '<button type="submit" value="clear" class="button">清除密钥</button>' : ''}</div>
      <p class="form-error" aria-live="polite"></p></form>`, '', 'settings-panel') : '') +
    panel('百炼语音', `<form class="form" data-form="voice-service">
      <p class="muted">${speech?.separate ? '已连接独立语音密钥。' : speech?.reuseModel ? '已使用外部大模型的百炼密钥。' : config.android ? '连接后支持 Serena 播报和普通话识别。使用 DeepSeek 或 OpenAI 时可在这里填写独立密钥。' : '可选。连接后使用百炼识别普通话，否则语音按钮调起 Windows 语音输入。'}${speech?.available ? '点击语音识别后，录音会发送给百炼转成文字。' : ' '}</p>
      ${field('apiKey', '百炼 API 密钥（中国内地）', '', { type: 'password', optional: true, attrs: 'autocomplete="off" maxlength="512"' })}
      <div class="actions"><button type="submit" value="connect" class="button primary">连接或测试百炼语音</button>${speech?.separate ? '<button type="submit" value="clear" class="button">清除独立密钥</button>' : ''}</div>
      <p class="form-error" aria-live="polite"></p></form>`, '', 'settings-panel')
}

export const views = { home, tasks, schedule, planner, notes, focus, holidays, habits, health, finance, sleep, cycle, apps, goals, mine, friends, find, moments, settings }
