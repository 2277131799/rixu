import { date, fail, shift, words } from './core.mjs'

const defaults = { ollama: 'http://127.0.0.1:11434', compatible: 'http://127.0.0.1:1234' }
export const modelDefaults = { enabled: false, protocol: 'compatible', address: defaults.compatible, name: '', autoStart: false }

export function modelSettings(data) {
  if (!data || typeof data.enabled !== 'boolean' || !Object.hasOwn(defaults, data.protocol)) fail('请选择本地模型协议。')
  const address = words(data.address || defaults[data.protocol], '本地服务地址', 160)
  let url
  try { url = new URL(address) } catch { fail('请输入有效的本地 HTTP 地址。') }
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || !['/', '/v1', '/v1/'].includes(url.pathname)) {
    fail('本地模型地址须为本机回环 HTTP 地址，例如 http://127.0.0.1:11434。')
  }
  const name = words(data.name ?? '', '模型标识', 150, !data.enabled)
  const autoStart = data.protocol === 'compatible' && data.autoStart === true
  if (autoStart && name && (!/^[\w][\w.\/-]*(?::\d+)?$/.test(name) || name.split('/').includes('..'))) {
    fail('自动启动需要 LM Studio 的模型标识，例如 qwen/qwen3-vl-4b:2。')
  }
  return { enabled: data.enabled, protocol: data.protocol, address: url.origin, name, autoStart }
}

const descriptions = {
  tasks: '待办事项', schedule: '日程', notes: '备忘录', focus: '番茄钟与专注统计', holidays: '节日', habits: '打卡',
  health: '体重与热量', finance: 'FIRE 与还款', sleep: '睡眠', cycle: '生理期',
}
const queryModules = Object.keys(descriptions)
const operations = {
  'tasks.create': { fields: 'title category date time quadrant', summary: '新建待办' },
  'tasks.edit': { fields: 'title category date time quadrant', target: true, summary: '修改待办' },
  'tasks.move': { fields: 'quadrant', target: true, summary: '调整事项象限' },
  'tasks.complete': { target: true, summary: '完成事项' },
  'tasks.cancel': { target: true, summary: '取消事项' },
  'tasks.delay': { fields: 'date time', target: true, summary: '延后事项' },
  'tasks.category': { fields: 'name', summary: '创建事项分类' },
  'notes.create': { fields: 'title type body', summary: '新建备忘录' },
  'notes.edit': { fields: 'title type body', target: true, summary: '修改备忘录' },
  'notes.delete': { target: true, summary: '删除备忘录' },
  'notes.type': { fields: 'name', summary: '创建备忘录类型' },
  'focus.start': { fields: 'task minutes rounds rest', summary: '开始专注' },
  'focus.pause': { fields: 'reason', summary: '暂停计时' },
  'focus.resume': { summary: '恢复计时' },
  'focus.rest': { summary: '开始轮间休息' },
  'focus.next': { summary: '开始下一轮专注' },
  'focus.end': { summary: '结束番茄钟' },
  'holidays.create': { fields: 'name date advance yearly', summary: '新建节日提醒' },
  'holidays.edit': { fields: 'name date advance yearly', target: true, summary: '修改节日提醒' },
  'holidays.delete': { target: true, summary: '删除节日提醒' },
  'habits.create': { fields: 'name emoji', summary: '新建习惯' },
  'habits.check': { target: true, summary: '打卡' },
  'habits.undo': { target: true, summary: '撤销本次打卡' },
  'health.record': { fields: 'type amount name', summary: '添加热量记录，type 取 intake 或 exercise' },
  'finance.create': { fields: 'name dueDay advance', summary: '新建每月还款提醒' },
  'finance.edit': { fields: 'name dueDay advance', target: true, summary: '修改每月还款提醒' },
  'finance.delete': { target: true, summary: '删除还款提醒' },
  'sleep.start': { summary: '开始睡眠计时' },
  'sleep.end': { summary: '结束睡眠计时' },
  'cycle.create': { fields: 'start end symptoms', summary: '记录实际经期' },
  'cycle.edit': { fields: 'start end symptoms', target: true, summary: '更新经期，以原开始日期为目标' },
}
const numeric = new Set(['quadrant', 'minutes', 'rounds', 'rest', 'advance', 'amount', 'dueDay'])
const maxCalls = 8
const queryIntents = queryModules.map((name) => name + '.query')
const knownIntents = new Set(['help', 'open', ...queryIntents, ...Object.keys(operations)])
const string = { type: 'string' }
const enumOf = (...values) => ({ type: 'string', enum: values })
function callSchema(intent, args = {}, requiredArgs = [], extra = {}, requiredExtra = []) {
  return {
    type: 'object', additionalProperties: false, required: ['intent', 'args', ...requiredExtra],
    properties: {
      intent: typeof intent === 'string' ? enumOf(intent) : intent,
      args: { type: 'object', additionalProperties: false, properties: args, required: requiredArgs },
      ...extra, request: string,
    },
  }
}
const requiredFields = { 'health.record': ['type', 'amount', 'name'], 'tasks.create': ['title'] }
const schema = {
  type: 'object', additionalProperties: false, required: ['calls'],
  properties: { calls: { type: 'array', minItems: 1, maxItems: maxCalls, items: {
    anyOf: [
      callSchema('help', {}, [], { message: string }),
      callSchema('open', {}, [], { page: enumOf(...queryModules, 'settings') }, ['page']),
      callSchema(enumOf(...queryIntents), {}, [], { period: enumOf('day', 'week', 'month', 'year'), date: string }),
      ...Object.entries(operations).map(([intent, spec]) => {
        const args = Object.fromEntries((spec.fields?.split(' ') ?? []).map((key) => [
          key, key === 'type' && intent === 'health.record' ? enumOf('intake', 'exercise')
            : { type: numeric.has(key) ? 'number' : key === 'yearly' ? 'boolean' : 'string' },
        ]))
        return callSchema(intent, args, requiredFields[intent], spec.target ? { target: string } : {}, spec.target ? ['target'] : [])
      }),
    ],
  } } },
}

function prompt(today, categories, noteTypes) {
  return [
    '你是日序的中文业务指令规划器。只返回一个 JSON 对象，格式为 {"calls":[{"intent":"操作名","args":{}}]}。按用户需求顺序拆成独立操作，一项需求对应一条。遇到“然后”“还有”或两句描述时不要遗漏后面的操作。',
    '意图模糊或缺少关键参数时，对该项使用 help 和 message 提问。查询请求不得转成写入请求。用户未明确要求删除、取消或完成时，不生成这些操作。',
    '每项可附 request（原话中对应这一项的连续片段）。如果同一句同时含查询和保存，写入项必须带各自的 request，且不能包含查询前缀。',
    '包含搜索、排序、图片或全局设置等复杂操作时，输出 open 和 page。对查询使用 <模块>.query，可带 period 或 date。period 为 day/week/month/year。',
    '对已有记录使用 target，写出用户说的完整名称或经期原开始日期；不要编造名称、ID 或改动未提及的字段。',
    '今天是 ' + today + '，明天是 ' + shift(today, 1) + '。按系统本地日历解析相对日期。日期格式 YYYY-MM-DD，24 小时 HH:MM。',
    '象限编码：0 重要紧急，1 重要不紧急，2 不重要紧急，3 不重要不紧急。类别只使用 ' + JSON.stringify(categories) + '；备忘录类型只使用 ' + JSON.stringify(noteTypes) + '。未指定类别、象限、时间或番茄轮数等可选项时可省略。',
    '饮食摄入必须用 health.record，args.type 为 intake，args.name 原样填写用户说出的食品名（明确未提供名称时才填空字符串），args.amount 为正数。新增会议或日程用 tasks.create。会议适合「工作」分类（该分类存在时）。',
    '例：“记一杯牛奶120千卡，明天12点有重要紧急会议，叫项目会”对应两项：' + JSON.stringify({ calls: [
      { intent: 'health.record', args: { type: 'intake', amount: 120, name: '牛奶' } },
      { intent: 'tasks.create', args: { title: '项目会', category: categories.includes('工作') ? '工作' : categories[0], date: shift(today, 1), time: '12:00', quadrant: 0 } },
    ] }),
    '模块：' + Object.entries(descriptions).map(([name, label]) => name + ' ' + label).join('，'),
    '可执行操作：' + Object.entries(operations).map(([name, spec]) => name + ' ' + spec.summary +
      (spec.target ? ' [target]' : '') + (spec.fields ? ' (' + spec.fields + ')' : '')).join('\n'),
  ].join('\n')
}

export async function localJson(config, instruction, input, outputSchema, transport = fetch, timeout = 30000, schemaName = 'desk_response', cancellation) {
  const messages = [{ role: 'system', content: instruction }, { role: 'user', content: typeof input === 'string' ? input : JSON.stringify(input) }]
  const ollama = config.protocol === 'ollama'
  const common = { model: config.name, messages, stream: false }
  const payload = ollama
    ? { ...common, format: outputSchema, options: { temperature: 0, num_predict: 1400 } }
    : { ...common, temperature: 0, max_tokens: 1800, response_format: { type: 'json_schema', json_schema: { name: schemaName, schema: outputSchema } } }
  let result
  try {
    const response = await transport(config.address + (ollama ? '/api/chat' : '/v1/chat/completions'), {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.any([AbortSignal.timeout(timeout), ...(cancellation ? [cancellation] : [])]),
    })
    if (!response.ok) fail('本地模型服务返回 HTTP ' + response.status + '。请检查服务和模型标识。')
    const value = await response.json()
    const content = ollama ? value.message?.content : value.choices?.[0]?.message?.content
    if (typeof content !== 'string' || content.length > 30000) fail('本地模型没有返回可执行的指令。')
    try { result = JSON.parse(content) } catch { fail('本地模型没有返回有效的 JSON 指令。') }
  } catch (error) {
    if (error.status === 400) throw error
    fail('无法连接本地模型，或推理超时。请确认模型服务已启动。')
  }
  return result
}

export async function inferCalls(config, text, context, transport = fetch) {
  const result = await localJson(config, prompt(context.today, context.categories, context.noteTypes), text, schema, transport, 120000, 'desk_tool_calls')
  if (!Array.isArray(result?.calls) || !result.calls.length || result.calls.length > maxCalls) fail('本地模型没有返回 1 至 8 条业务指令。')
  return result.calls
}

export function validatedModelRoute(result, text, today) {
  if (!result || !knownIntents.has(result.intent) || !result.args ||
      typeof result.args !== 'object' || Array.isArray(result.args)) fail('本地模型返回了无效的业务指令。')
  const { intent } = result
  if (intent === 'help') return { help: words(result.message || '请说明要操作的模块、事项名称和时间。', '说明', 250) }
  if (intent === 'open') return { page: [...queryModules, 'settings'].includes(result.page) ? result.page : 'tasks' }
  const [module, action] = intent.split('.')
  if (action === 'query') {
    const period = ['day', 'week', 'month', 'year'].includes(result.period) ? result.period : undefined
    return { module, period, offset: 0, date: result.date ? date(result.date) : undefined }
  }
  const spec = operations[intent]
  if (!spec) fail('本地模型返回了无效的业务操作。')
  if (action === 'delete' && !/删除|删掉|移除|清除/.test(text)) fail('请明确指定要删除的记录名称。')
  if (action === 'cancel' && !/取消|撤销|不用做|作废/.test(text)) fail('请明确指定要取消的事项。')
  if (action === 'complete' && !/完成|做完|搞定|标为已办|标成已办|结掉/.test(text)) fail('请明确指定要设为完成的事项。')
  if (/^(?:请|帮我|麻烦你|能不能|可以|我想|我想知道|\s)*(?:查询|查看|看看|查一下|显示|列出|告诉我|有哪些)/.test(text)) {
    fail('这条消息看起来是查询，请直接说出要执行的操作。')
  }
  const accepted = spec.fields?.split(' ') ?? []
  const args = Object.fromEntries(accepted.filter((key) => Object.hasOwn(result.args, key)).map((key) => [key, result.args[key]]))
  if (intent === 'tasks.create') Object.assign(args, { date: args.date ?? today, quadrant: args.quadrant ?? 1, time: args.time ?? '' })
  if (intent === 'focus.start') Object.assign(args, { minutes: args.minutes ?? 25, rounds: args.rounds ?? 1, rest: args.rest ?? 5 })
  if (intent === 'holidays.create') Object.assign(args, { advance: args.advance ?? 3, yearly: args.yearly ?? true })
  if (intent === 'finance.create') args.advance ??= 3
  if (intent === 'cycle.create') args.start ??= today
  const target = spec.target ? words(result.target, '现有记录名称', 100) : undefined
  if (['cancel', 'delete', 'complete'].includes(action) && !text.includes(target)) fail('请在指令中写出完整的记录名称。')
  return { module, action, args, name: target }
}
