import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createBusiness } from '../lib/business.mjs'
import { openStore } from '../lib/core.mjs'
import { createWorkspaceSync } from '../lib/workspace-sync.mjs'
import { previewStatement } from '../lib/statement.mjs'
import { readFile } from 'node:fs/promises'

function directory(test) {
  const paths = mkdtempSync(join(tmpdir(), 'rixu-journal-'))
  test.after(() => rmSync(paths, { recursive: true, force: true }))
  return paths
}

test('账本以分计算，转账只调整余额，预算和前期对比按日期统计', (t) => {
  const business = createBusiness(openStore(join(directory(t), 'work.json')))
  const act = (action, args) => business.execute('ledger', action, args)
  const wallet = act('account', { name: '钱包', group: '资金', type: '现金', opening: 100 }).id
  const card = act('account', { name: '卡', group: '信贷', type: '信用卡', opening: 40 }).id
  act('entry', { type: 'income', account: wallet, category: 'income-0', date: '2026-02-03', amount: 18.12 })
  act('entry', { type: 'expense', account: card, category: 'expense-0', date: '2026-02-03', amount: 17.52 })
  act('entry', { type: 'transfer', account: wallet, to: card, date: '2026-02-04', amount: 28 })
  act('entry', { type: 'expense', date: '2026-01-01', amount: 14 })
  act('budget', { month: '2026-02', amount: 30, category: 'expense-0' })
  const report = business.query('ledger', { date: '2026-02-03', period: 'month' })
  assert.deepEqual(report.totals, { income: 1812, expense: 1752, net: 60 })
  assert.deepEqual(report.accounts.map(({ balance }) => balance), [9012, 2952])
  assert.equal(report.comparisons[1].previous.expense, 1400)
  assert.equal(report.budgets[0].spent, 1752)
  assert.throws(() => act('account-delete', { id: wallet }), /已有流水/)
  assert.throws(() => act('import', { key: 'a'.repeat(64), entries: [{ type: 'expense', amount: 2, date: '2026-02-02' }, { type: 'income', amount: 2, date: '2026-02-31' }] }), /日期/)
  assert.equal(business.query('ledger', { date: '2026-02-03', period: 'month' }).entries.length, 3)
})

test('食物体积、套餐、运动和测量进入所选日期，最近使用保留计数', (t) => {
  const business = createBusiness(openStore(join(directory(t), 'work.json')))
  const act = (action, args) => business.execute('health', action, args)
  const date = '2026-02-03'
  const add = (kind, item, meal, quantity, quantityUnit) => act('catalog-record', { kind, item, meal, quantity, quantityUnit, date })
  add('foods', 'food-12', '午餐', .25, 'l')
  add('foods', 'food-12', '午餐', 100, 'ml')
  const preset = act('catalog-item', { kind: 'presets', name: '工作餐', rate: 400 }).id
  add('presets', preset, '午餐', 1)
  add('sports', 'sport-0', '', 30)
  act('measurement', { kind: 'weight', date, value: 61.2 })
  act('measurement', { kind: 'circumference', date, part: '腰围', value: 75 })
  const result = business.query('health', { date })
  assert.equal(result.intake, 614)
  assert.equal(result.exercise, 101)
  assert.equal(result.todayEntries.filter((item) => item.meal === '午餐').length, 3)
  assert.equal(result.foods.find((item) => item.id === 'food-12').uses, 2)
  assert.equal(result.weight, 61.2)
  assert.equal(result.history.find((item) => item.kind === 'circumference').part, '腰围')
  assert.equal(business.query('health', { date: '2026-02-02' }).weight, null)
})

test('实际 XLSX 文件能预览并标记无法解析的行', async () => {
  const file = (await readFile(new URL('./fixtures/statement.xlsx', import.meta.url))).toString('base64')
  const result = await previewStatement({ file }, [{ id: 'meal', type: 'expense', name: '餐饮' }], { enabled: false })
  assert.deepEqual(result.entries.map(({ date, type, amount, category }) => [date, type, amount, category]), [
    ['2026-02-03', 'expense', 17.52, 'meal'], ['2026-02-04', 'income', 110.25, ''],
  ])
  assert.equal(result.rejected.length, 1)
})

test('账单模型只接收必要字段并拒绝其他收支类型的分类建议', async () => {
  const file = (await readFile(new URL('./fixtures/statement.xlsx', import.meta.url))).toString('base64')
  const categories = [{ id: 'meal', type: 'expense', name: '快餐' }, { id: 'salary', type: 'income', name: '工资' }]
  const model = { enabled: true, protocol: 'compatible', name: 'local-test', address: 'http://127.0.0.1:1234' }
  const { entries, classified } = await previewStatement({ file, useModel: true }, categories, model, async (_url, options) => {
    const request = JSON.parse(options.body)
    const prompt = JSON.parse(request.messages[1].content)
    assert.deepEqual(prompt.rows, [{ index: 0, type: 'expense', note: '餐饮' }])
    const content = JSON.stringify({ items: [{ index: 0, category: 'salary' }, { index: 9, category: 'meal' }, { index: 0, category: 'meal' }] })
    return Response.json({ choices: [{ message: { content } }] })
  })
  assert.equal(classified, 1)
  assert.equal(entries[0].category, 'meal')
})

test('两台独立本地工作区通过同步接口合并记录并保留冲突，另一个账号隔离', async (t) => {
  const directoryPath = directory(t)
  const cloud = new Map()
  const users = new Map([['a@example.com', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'], ['b@example.com', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb']])
  const response = (value, status = 200) => Response.json(value, { status })
  const transport = async (url, options) => {
    const route = new URL(url)
    const data = options.body ? JSON.parse(options.body) : null
    if (route.pathname.startsWith('/auth/v1/')) {
      const id = users.get(data?.email)
      return id ? response({ access_token: id, refresh_token: id, expires_in: 3600, user: { id } }) : response({}, 401)
    }
    const id = options.headers.Authorization.slice(7)
    assert.ok([...users.values()].includes(id))
    const owner = data?.owner ?? route.searchParams.get('owner')?.slice(3)
    assert.equal(owner, id)
    const previous = cloud.get(id)
    if (options.method === 'GET') return response(previous ? [previous] : [])
    if (options.method === 'POST') { cloud.set(id, data); return response({}) }
    if (route.searchParams.get('revision') !== `eq.${previous.revision}`) return response([])
    cloud.set(id, data)
    return response([data])
  }
  const first = createWorkspaceSync(join(directoryPath, 'one', 'work.json'), transport)
  const second = createWorkspaceSync(join(directoryPath, 'two', 'work.json'), transport)
  const configure = (device) => device.action({ action: 'configure', url: 'https://test.supabase.co', key: 'sb_publishable_fakevalue' })
  const login = (device, email, action = 'login') => device.action({ action, email, password: 'test-only' })
  const refresh = (device) => device.action({ action: 'sync' })
  await configure(first); await configure(second)
  await login(first, 'a@example.com', 'register'); await login(second, 'a@example.com')
  const record = { id: 'one', title: '任务', date: '2026-02-03' }
  first.store.change((workspace) => workspace.tasks.push(record))
  second.store.change((workspace) => workspace.notes.push({ id: 'two', title: '备忘' }))
  await refresh(first); await refresh(second); await refresh(first)
  assert.equal(first.store.read().notes.length, 1)
  assert.equal(second.store.read().tasks[0].title, '任务')
  first.store.change((workspace) => { workspace.tasks[0].title = '第一台' })
  second.store.change((workspace) => { workspace.tasks[0].title = '第二台' })
  await refresh(first)
  await assert.rejects(refresh(second), { status: 409 })
  assert.equal(second.store.read().tasks[0].title, '第二台')
  await second.action({ action: 'resolve', choice: 'cloud' })
  assert.equal(second.store.read().tasks[0].title, '第一台')
  await second.action({ action: 'logout' }); await login(second, 'b@example.com')
  assert.equal(second.store.read().tasks.length, 0)
  await first.action({ action: 'logout' }); await second.action({ action: 'logout' })
})
