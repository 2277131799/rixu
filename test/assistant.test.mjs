import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openStore, secretaryPreferences } from '../lib/core.mjs'
import { createBusiness } from '../lib/business.mjs'
import { createSecretary } from '../lib/secretary.mjs'
import { createModelConnection } from '../lib/model-connection.mjs'

test('模型发现列出本地服务公布的标识，保存前不修改设置', async (t) => {
  const { store, business } = setup(t)
  const preferences = secretaryPreferences(store)
  const original = preferences.read()
  const secretary = createSecretary(preferences, business, async (url) => {
    assert.equal(url, 'http://127.0.0.1:1234/v1/models')
    return Response.json({ data: [{ id: 'fixture/a:2' }, { id: 'fixture/b' }, { id: 'fixture/a:2' }, null] })
  })
  const settings = { protocol: 'compatible', address: 'http://127.0.0.1:1234/v1' }
  assert.deepEqual(await secretary.listModels(settings), { models: ['fixture/a:2', 'fixture/b'] })
  await assert.rejects(secretary.listModels({ ...settings, address: 'http://elsewhere.invalid' }), /本机回环/)
  assert.deepEqual(preferences.read(), original)
})

test('LM Studio 服务停止后按需启动并恢复配置的模型，多个连接合用一次启动', async () => {
  const model = { enabled: true, protocol: 'compatible', autoStart: true, address: 'http://127.0.0.1:1234', name: 'qwen/qwen3-vl-4b:2' }
  const commands = []
  let serving = false
  let loaded = false
  const connection = createModelConnection(async (url) => {
    assert.equal(url, model.address + '/api/v1/models')
    if (!serving) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })
    return Response.json({ models: [{ key: 'qwen/qwen3-vl-4b', type: 'llm', loaded_instances: loaded ? [{ id: model.name }] : [] }] })
  }, async (args) => {
    commands.push(args)
    if (args[0] === 'server') serving = true
    if (args[0] === 'load') loaded = true
  })
  const [left, right] = await Promise.all([connection.connect(model), connection.connect(model)])
  assert.deepEqual(left, { state: 'online', name: model.name })
  assert.deepEqual(right, left)
  assert.deepEqual(commands, [
    ['server', 'start', '--bind', '127.0.0.1', '--port', '1234'],
    ['load', 'qwen/qwen3-vl-4b', '--identifier', model.name],
  ])
  await connection.connect(model)
  assert.equal(commands.length, 2)
  loaded = false
  await connection.connect(model)
  assert.equal(commands.length, 3)
})

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'desk-companion-'))
  const path = join(dir, 'workspace.json')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = openStore(path)
  const business = createBusiness(store)
  return { store, business, secretary: createSecretary(secretaryPreferences(store), business), path }
}
const at = (value) => +new Date(value)
const start = at('2026-12-08T09:00')
const today = '2026-12-08'
const taskFields = { title: '周报', category: '工作', date: today, time: '10:00', quadrant: 0 }

test('规划复用待办日期和状态，支持跨年周、整月过滤、闰年边界以及远期安排', (t) => {
  const { business } = setup(t)
  const add = (title, date, time = '10:00') => business.execute('tasks', 'create', { ...taskFields, title, date, time }, start)
  const monday = add('本年最后一个周一', '2026-12-28')
  const friday = add('元旦', '2027-01-01', '09:00')
  const canceled = add('已取消安排', '2027-01-01')
  const summer = add('远期规划', '2027-08-10')
  business.execute('tasks', 'complete', { id: friday.id }, start)
  business.execute('tasks', 'cancel', { id: canceled.id }, start)
  const week = business.query('planner', { period: 'week', date: '2027-01-01' }, start)
  assert.deepEqual([week.start, week.end], ['2026-12-28', '2027-01-04'])
  assert.deepEqual(week.tasks.map((task) => task.id), [monday.id, friday.id])
  const day = business.query('planner', { period: 'day', date: '2027-01-01' }, start)
  assert.deepEqual(day.tasks.map(({ id, status }) => [id, status]), [[friday.id, 'done']])
  const currentYear = business.query('planner', { period: 'year', date: '2027-01-01' }, start)
  assert.deepEqual(currentYear.tasks.map((task) => task.id), [friday.id, summer.id])
  const newYearMonth = business.query('planner', { period: 'month', date: '2027-01-31' }, start)
  assert.deepEqual([newYearMonth.start, newYearMonth.end, newYearMonth.previous, newYearMonth.next],
    ['2027-01-01', '2027-02-01', '2026-12-31', '2027-02-28'])
  assert.deepEqual(newYearMonth.tasks.map((task) => task.id), [friday.id])
  const leapMonth = business.query('planner', { period: 'month', date: '2028-01-31' }, start)
  assert.equal(leapMonth.next, '2028-02-29')
  const leapYear = business.query('planner', { period: 'year', date: '2028-02-29' }, start)
  assert.deepEqual([leapYear.previous, leapYear.next], ['2027-02-28', '2029-02-28'])
  assert.throws(() => business.query('planner', { period: 'quarter' }, start), /日、周、月或年/)
  assert.throws(() => business.query('planner', { date: '2027-02-29' }, start), /有效日期/)
})

test('晨间和晚间各一次，业务事件不自动呈报，重新打开数据仍然去重', (t) => {
  const { business, secretary, path } = setup(t)
  assert.deepEqual(secretary.due('clock', start), [])
  const item = business.execute('tasks', 'create', taskFields, start)
  const morning = secretary.due('open', start)
  assert.deepEqual(morning.map((report) => report.kind), ['morning'])
  assert.equal(morning[0].snapshot.priority[0].id, item.id)
  business.execute('holidays', 'create', { name: '节日', date: today, advance: 4 }, start)
  assert.deepEqual(secretary.due('open', start), [])
  assert.deepEqual(secretary.due('clock', at('2026-12-08T21:59:59')), [])
  const evening = secretary.due('clock', at('2026-12-08T22:00'))
  assert.equal(evening.length, 1)
  assert.equal(evening[0].kind, 'evening')
  assert.equal(evening[0].status, 'warning')
  const reopened = openStore(path)
  assert.deepEqual(createSecretary(secretaryPreferences(reopened), createBusiness(reopened)).due('open', at('2026-12-08T23:59')), [])
  assert.equal(secretary.due('open', at('2026-12-09T09:00'))[0].kind, 'morning')
})
test('关闭秘书时的首次打开记账，设置晚间时间并限制晚间次数', (t) => {
  const { secretary } = setup(t)
  secretary.configure({ enabled: false, voice: false, evening: '18:45', template: 'formal' })
  assert.deepEqual(secretary.due('open', start), [])
  assert.deepEqual(secretary.due('clock', at('2026-12-08T18:45')), [])
  secretary.configure({ enabled: true, voice: false, evening: '19:00', template: 'formal' })
  assert.deepEqual(secretary.due('open', at('2026-12-08T18:55')), [])
  assert.deepEqual(secretary.due('clock', at('2026-12-08T19:00')).map((report) => report.kind), ['evening'])
  secretary.configure({ enabled: true, voice: true, evening: '23:00', template: 'formal' })
  assert.deepEqual(secretary.due('clock', at('2026-12-08T23:00')), [])
})
test('晚间简报只在设定分钟呈报，错过后可主动查询', (t) => {
  const { secretary } = setup(t)
  assert.deepEqual(secretary.due('clock', at('2026-12-08T22:01')), [])
  assert.deepEqual(secretary.due('open', at('2026-12-08T22:30')).map((report) => report.kind), ['morning'])
  assert.equal(secretary.panel(at('2026-12-08T22:30')).kind, 'manual')
  assert.deepEqual(secretary.due('open', at('2026-12-09T22:00')).map((report) => report.kind), ['morning', 'evening'])
})
test('秘书指令经由业务校验，跨象限、延后及状态进入对应日程', (t) => {
  const { business, store, secretary } = setup(t)
  const item = business.execute('tasks', 'create', taskFields, start)
  business.execute('tasks', 'move', { id: item.id, quadrant: 3 }, start)
  assert.throws(() => secretary.quick('tasks', 'delay', { id: item.id, date: '2026-12-07' }, start), /更晚/)
  assert.equal(store.read().events.length, 2)
  assert.equal(secretary.command('请帮我延后 周报 到明天', start).changed, true)
  assert.equal(business.query('schedule', {}, start).tasks[0].date, '2026-12-09')
  assert.match(secretary.command('明天的日程', start).message, /周报/)
  assert.equal(secretary.command('完成 周报', start).changed, true)
  assert.equal(business.query('today', {}, start).done[0].quadrant, 3)
  assert.equal(business.query('today', {}, start).delayed.length, 1)
  assert.equal(secretary.command('自定义习惯图片', start).page, 'habits')
  assert.equal(secretary.command('新增待办 明天 10:30 演练', start).changed, true)
  assert.equal(business.query('schedule', {}, start).tasks.find((task) => task.title === '演练').time, '10:30')
})
test('番茄钟跨午夜正确累计，每轮等待主动选择且旧窗口不能重复提交', (t) => {
  const { business } = setup(t)
  const midnight = at('2026-12-09T00:00')
  const minute = 60000
  const run = (action, data, offset) => business.execute('focus', action, data, midnight + minute * offset)
  run('start', { task: '复习', minutes: 20, rest: 5, rounds: 2 }, -10)
  run('pause', { reason: '接电话' }, -5)
  run('resume', {}, 5)
  const first = business.query('focus-timer', {}, midnight + 22 * minute)
  assert.equal(first.phase, 'focus')
  assert.equal(first.status, 'choice')
  const selection = { session: first.id, round: first.round, phase: first.phase }
  assert.equal(run('rest', selection, 23).phase, 'rest')
  assert.throws(() => run('next', selection, 24), /轮次已处理/)
  assert.equal(business.query('focus-timer', {}, midnight + 28 * minute).status, 'choice')
  assert.equal(run('next', { ...selection, phase: 'rest' }, 29).round, 2)
  assert.equal(business.query('focus', { period: 'day' }, midnight + 60 * minute).minutes, 35)
  assert.equal(business.query('focus', { period: 'day' }, midnight + 60 * minute).previousMinutes, 5)
  assert.equal(business.query('focus', { period: 'week' }, midnight + 60 * minute).minutes, 40)
  assert.throws(() => run('next', {}, 61), /所有设定/)
  run('end', {}, 62)
  assert.equal(business.query('focus-timer', {}, midnight + 63 * minute), null)
})
test('本地推理通过受控路由处理自然语言，查询或错误参数不会变更数据', async (t) => {
  const { store, business } = setup(t)
  let result = { intent: 'tasks.create', args: { title: '课程演示', date: '2026-12-10', time: '14:30', quadrant: 0, category: '学习' } }
  let protocol = 'ollama'
  const secretary = createSecretary(secretaryPreferences(store), business, async (url, request) => {
    const expected = protocol === 'ollama' ? 'http://127.0.0.1:11434/api/chat' : 'http://localhost:1234/v1/chat/completions'
    assert.equal(url, expected)
    assert.equal(request.redirect, 'error')
    const input = JSON.parse(request.body)
    assert.equal(input.messages[0].role, 'system')
    assert.ok(input.format ?? input.response_format)
    const content = JSON.stringify({ calls: Array.isArray(result) ? result : [result] })
    const payload = protocol === 'ollama' ? { message: { content } } : { choices: [{ message: { content } }] }
    return new Response(JSON.stringify(payload))
  })
  const config = { enabled: true, voice: false, evening: '22:00', template: 'concise' }
  const model = { enabled: true, protocol, address: 'http://127.0.0.1:11434', name: 'fixture' }
  assert.throws(() => secretary.configure({ ...config, model: { ...model, address: 'http://example.com' } }), /回环/)
  secretary.configure({ ...config, model })
  assert.equal((await secretary.command('后天下午两点半我得做课程演示，放进重要紧急的学习安排里', start)).changed, true)
  assert.equal(business.query('tasks').tasks[0].time, '14:30')
  result = { intent: 'tasks.edit', target: '课程演示', args: { time: '15:00' } }
  await secretary.command('把课程演示改为下午三点', start)
  assert.equal(business.query('tasks').tasks[0].category, '学习')
  assert.equal(business.query('tasks').tasks[0].time, '15:00')
  result = { intent: 'tasks.create', args: { title: '误写' } }
  assert.match((await secretary.command('查看我明天的任务', start)).message, /查询/)
  result.args.date = '2026-02-31'
  assert.match((await secretary.command('新增任务', start)).message, /有效日期/)
  assert.equal(business.query('tasks').tasks.length, 1)
  protocol = 'compatible'
  result = { intent: 'schedule.query', date: '2026-12-10', args: {} }
  secretary.configure({ ...config, model: { ...model, protocol, address: 'http://localhost:1234/v1' } })
  assert.match((await secretary.command('后天下午排了啥？', start)).message, /15:00 课程演示/)
  result = [
    { intent: 'health.record', args: { type: 'intake', amount: 50, name: '苹果' } },
    { intent: 'tasks.create', args: { title: '学术研讨会', category: '工作', date: '2026-12-09', time: '12:00', quadrant: 0 } },
  ]
  const both = await secretary.command('帮我记录摄入苹果50千卡，我明天12点有重要紧急的学术研讨会', start)
  assert.deepEqual(both.steps.map((s) => [s.tool, s.changed]), [['health.record', true], ['tasks.create', true]])
  assert.match(both.message, /苹果 · 50 千卡/)
  assert.match(both.message, /学术研讨会 · 2026-12-09 12:00 · 工作 · 重要且紧急/)
  assert.deepEqual(both.pages, ['health', 'tasks'])
  result = [{ intent: 'tasks.create', args: { title: '无效日期', date: '2026-02-31' } }, result[0]]
  const partial = await secretary.command('安排事项，记录苹果50千卡', start)
  assert.equal(partial.steps[0].failed, true)
  assert.equal(partial.steps[1].changed, true)
  assert.equal(business.query('health', {}, start).intake, 100)
  assert.equal(business.query('tasks').tasks.length, 2)
})
test('习惯、备忘录、健康、FIRE、节日和生理期按业务校验保存', (t) => {
  const { business, secretary } = setup(t)
  const habit = business.execute('habits', 'create', { name: '单词' }, start)
  secretary.command('打卡 单词', start)
  assert.equal(business.query('habits')[0].counts[today], 1)
  business.execute('habits', 'undo', { id: habit.id }, start)
  assert.deepEqual(business.query('habits')[0].counts, {})
  const note = business.execute('notes', 'create', { title: '学习', type: '学习', body: '第一版' }, start)
  business.execute('notes', 'edit', { id: note.id, title: '复盘', type: '工作', body: '第二版' }, start)
  assert.equal(business.query('notes').notes[0].body, '第二版')
  business.execute('notes', 'delete', { id: note.id }, start)
  assert.equal(business.query('notes').notes.length, 0)
  business.execute('health', 'profile', { weight: 70, target: 65, height: 170, age: 28, sex: 'male', activity: 1.2, weeks: 12, exerciseGoal: 200 }, start)
  secretary.command('记录摄入 500 千卡 午饭', start)
  secretary.command('记录运动消耗 220 千卡 快走', start)
  const snapshot = business.query('today', {}, start)
  assert.equal(snapshot.calories.net, 280)
  assert.equal(snapshot.calories.exerciseStatus, '已达运动目标')
  business.execute('finance', 'plan', { years: 20, spend: 6000, age: 22, withdrawal: 4, assets: 0 }, start)
  business.execute('finance', 'create', { name: '信用卡', dueDay: 31, advance: 3 }, start)
  const finance = business.query('finance', {}, at('2027-02-27T09:00'))
  assert.equal(finance.results.income, 13500)
  assert.equal(finance.reminders[0].next, '2027-02-28')
  business.execute('holidays', 'create', { name: '纪念日', date: '2024-02-29', advance: 2, yearly: true }, start)
  assert.equal(business.query('holidays', {}, start)[0].next, '2028-02-29')
  business.execute('cycle', 'create', { start: '2026-11-13', end: '2026-11-17' }, start)
  assert.equal(business.query('cycle', {}, start).next, '2026-12-11')
})
test('睡眠计时跨夜，异常规则和年平均图正常', (t) => {
  const { business } = setup(t)
  const sleep = at('2026-12-08T01:30')
  const wake = at('2026-12-08T06:30')
  assert.throws(() => business.execute('sleep', 'end', {}, sleep), /先开始/)
  business.execute('sleep', 'start', {}, sleep)
  assert.equal(business.execute('sleep', 'end', {}, wake).minutes, 300)
  const year = business.query('sleep', { period: 'year' }, start)
  assert.equal(year.average, 300)
  assert.equal(year.anomalies, 1)
  assert.equal(year.entries[0].flags.length, 2)
  assert.equal(year.bars[11].minutes, 300)
})
