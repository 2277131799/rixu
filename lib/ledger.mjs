import { atDay, create, date, day, fail, find, number, remove, shift, span, words } from './core.mjs'

export const accountTypes = {
  资金: ['现金', '储蓄卡', '微信', '支付宝', 'QQ钱包', '京东金融', '公积金', '医保', '数字人民币', '其他'],
  信贷: ['信用卡', '花呗', '白条', '其他'], 充值: ['公交卡', '饭卡', '会员卡', '押金', '其他'],
  投资: ['股票', '基金', '虚拟货币', '其他'], 债务: ['借入', '借出'],
}
const defaults = Object.entries({
  expense: ['餐饮', '日用', '交通', '娱乐', '旅行', '购物', '美容', '学习', '办公', '宠物', '通讯', '住房', '孩子', '其他'],
  income: ['工资', '奖金', '兼职', '投资收益', '报销', '其他'],
}).flatMap(([type, names]) => names.map((name, index) => ({ id: `${type}-${index}`, type, name })))
const emptyLedger = () => ({ accounts: [], entries: [], categories: defaults.map((item) => ({ ...item })), budgets: [], imports: [] })
export const cents = (value, label = '金额', min = 0) => Math.round(number(value, label, min, 1000000000) * 100)

function entryFields(ledger, data) {
  const { type } = data
  if (!['expense', 'income', 'transfer'].includes(type)) fail('请选择收支类型。')
  const account = data.account ? find(ledger.accounts, data.account, '账户').id : ''
  const to = type === 'transfer' ? find(ledger.accounts, data.to, '转入账户').id : ''
  if (type === 'transfer' && (!account || account === to)) fail('请选择两个不同的账户。')
  const category = type !== 'transfer' && data.category ? find(ledger.categories, data.category, '分类') : null
  if (category && category.type !== type) fail('分类与收支类型不符。')
  return { type, account, to, category: category?.id ?? '', amount: cents(data.amount, '金额', 0.01), date: date(data.date), note: words(data.note ?? '', '说明', 180, true) }
}

export function ledgerActions(state, action, data) {
  const ledger = state.finance.ledger ??= emptyLedger()
  const { accounts, entries, categories, budgets, imports } = ledger
  switch (action) {
    case 'account': {
      if (!Object.hasOwn(accountTypes, data.group) || !accountTypes[data.group].includes(data.type)) fail('请选择有效的账户类型。')
      const item = { name: words(data.name, '账户名称', 60), group: data.group, type: data.type, opening: cents(data.opening, '初始余额或欠款', -1000000000) }
      return data.id ? Object.assign(find(accounts, data.id, '账户'), item) : create(accounts, item)
    }
    case 'account-delete':
      if (entries.some((entry) => entry.account === data.id || entry.to === data.id)) fail('该账户已有流水，请先调整流水归属。')
      return remove(accounts, data.id)
    case 'category': {
      const original = data.id ? find(categories, data.id, '分类') : null
      const type = original?.type ?? data.type
      if (!['income', 'expense'].includes(type)) fail('请选择分类的收支类型。')
      const name = words(data.name, '分类名称', 32)
      if (categories.some((item) => item.type === type && item.name === name && item !== original)) fail('该分类名称已存在。')
      return original ? Object.assign(original, { name }) : create(categories, { type, name })
    }
    case 'category-delete':
      if (entries.some((entry) => entry.category === data.id) || budgets.some((entry) => entry.category === data.id)) fail('该分类仍用于流水或预算。')
      return remove(categories, data.id)
    case 'entry': {
      const item = entryFields(ledger, data)
      return data.id ? Object.assign(find(entries, data.id, '流水'), item) : create(entries, item)
    }
    case 'entry-delete': return remove(entries, data.id)
    case 'budget': {
      if (typeof data.month !== 'string') fail('请选择预算月份。')
      const month = date(data.month + '-01').slice(0, 7)
      const category = data.category || ''
      if (category && find(categories, category, '分类').type !== 'expense') fail('请选择支出分类。')
      const item = { month, category, amount: cents(data.amount, '预算') }
      const editing = data.id ? find(budgets, data.id, '预算') : null
      const matching = budgets.find((budget) => budget.month === month && budget.category === category)
      if (editing && matching && editing !== matching) fail('该月份已设定此预算。')
      const existing = editing ?? matching
      if (existing && item.amount === 0) return remove(budgets, existing.id)
      if (!item.amount) return { id: null }
      return existing ? Object.assign(existing, item) : create(budgets, item)
    }
    case 'import': {
      if (!Array.isArray(data.entries) || !data.entries.length || data.entries.length > 1000 || !/^[a-f0-9]{64}$/.test(data.key)) fail('无有效的待导入流水。')
      if (imports.includes(data.key)) fail('这份工作簿已导入。')
      const records = data.entries.map((item) => entryFields(ledger, item))
      for (const item of records) create(entries, item)
      imports.push(data.key)
      return { count: records.length }
    }
    default: return fail('无法识别账本操作。')
  }
}

function totals(entries) {
  let income = 0
  let expense = 0
  for (const item of entries) {
    if (item.type === 'income') income += item.amount
    if (item.type === 'expense') expense += item.amount
  }
  return { income, expense, net: income - expense }
}

export function ledgerView(state, selected, period, today) {
  const { accounts, entries, categories, budgets } = state.finance.ledger ?? emptyLedger()
  const anchor = date(selected ?? today)
  const [start, end] = span(period, anchor)
  const within = (from, to) => entries.filter((entry) => entry.date >= from && entry.date < to)
  const current = within(start, end)
  const month = anchor.slice(0, 7)
  const monthly = entries.filter((entry) => entry.type === 'expense' && entry.date.startsWith(month + '-'))
  const breakdown = (type) => {
    const sums = new Map()
    for (const entry of current.filter((item) => item.type === type)) sums.set(entry.category, (sums.get(entry.category) ?? 0) + entry.amount)
    return [...sums].map(([id, amount]) => ({ name: categories.find((item) => item.id === id)?.name ?? '未分类', amount })).sort((a, b) => b.amount - a.amount)
  }
  const series = []
  const daily = period === 'day'
  for (let key = daily ? shift(start, -6) : start; key < end;) {
    const next = period === 'year' ? span('month', key)[1] : shift(key, 1)
    series.push({ label: period === 'year' ? String(atDay(key).getMonth() + 1) + '月' : key.slice(5), ...totals(within(key, next)) })
    key = next
  }
  return {
    anchor, today, accountTypes, categories, totals: totals(current), series,
    entries: current.slice().reverse().sort((a, b) => b.date.localeCompare(a.date)),
    accounts: accounts.map((account) => {
      const liability = account.group === '信贷' || account.type === '借入'
      const movement = entries.reduce((sum, entry) => sum + (entry.to === account.id ? entry.amount : 0) + (entry.account === account.id ? (entry.type === 'income' ? entry.amount : -entry.amount) : 0), 0)
      return { ...account, liability, balance: account.opening + (liability ? -movement : movement) }
    }),
    breakdown: { income: breakdown('income'), expense: breakdown('expense') },
    comparisons: ['week', 'month', 'year'].map((period) => {
      const [start, end, previous] = span(period, anchor)
      return { period, current: totals(within(start, end)), previous: totals(within(previous, start)) }
    }),
    budgets: budgets.filter((item) => item.month === month).map((item) => ({ ...item, spent: monthly.filter((entry) => !item.category || entry.category === item.category).reduce((sum, entry) => sum + entry.amount, 0) })),
  }
}
