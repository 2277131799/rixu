import { fail, words } from './core.mjs'
import { localJson, modelDefaults } from './local-model.mjs'

const providers = {
  qwen: { label: '阿里云百炼（通义千问）', model: 'qwen-plus', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', extra: { enable_thinking: false } },
  deepseek: { label: 'DeepSeek', model: 'deepseek-flash', endpoint: 'https://api.deepseek.com/chat/completions', extra: { thinking: { type: 'disabled' } } },
  openai: { label: 'OpenAI', model: 'gpt-4.1-mini', endpoint: 'https://api.openai.com/v1/chat/completions' },
}
export const cloudAddress = 'http://127.0.0.1:1'
const validKey = (key) => typeof key === 'string' && key.length >= 10 && key.length <= 512 && /^[A-Za-z0-9_.-]+$/.test(key)
const modeSchema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false }

export async function createCloudModel(vault, transport = fetch, { desktop = false } = {}) {
  const supported = Object.keys(providers).filter((name) => !desktop || name !== 'openai')
  let config = { keys: {}, mode: '', active: '' }
  try {
    const saved = await vault?.read()
    if (saved && supported.includes(saved.provider) && validKey(saved.key)) {
      config = { keys: { [saved.provider]: saved.key }, mode: saved.provider, active: saved.provider }
    } else if (saved?.keys) {
      const keys = Object.fromEntries(supported.filter((name) => validKey(saved.keys[name])).map((name) => [name, saved.keys[name]]))
      const active = Object.hasOwn(keys, saved.active) ? saved.active : Object.keys(keys)[0] ?? ''
      config = { keys, active, mode: saved.mode === 'auto' ? 'auto' : active }
    }
  } catch { /* Existing credential vault may be unavailable after a device restore. */ }

  const status = () => ({ provider: config.mode || 'qwen', active: config.active, configured: !!config.active, providers: Object.keys(config.keys),
    options: [...supported.map((name) => [name, providers[name].label]), ['auto', '自动选择已配置服务']] })
  const model = (name = config.active) => ({ ...modelDefaults, protocol: 'compatible', address: cloudAddress, enabled: !!name, name: name ? providers[name].model : '' })

  async function request(name, key, options) {
    if (!name || !key) fail('请在秘书设置中连接外部大模型。')
    const provider = providers[name]
    const payload = JSON.parse(options.body)
    const schema = payload.response_format?.json_schema?.schema
    const messages = [...payload.messages, { role: 'user', content: '仅返回一个 JSON 对象。必须符合以下 JSON Schema：' + JSON.stringify(schema) }]
    let response
    try {
      response = await transport(provider.endpoint, {
        method: 'POST', redirect: 'error', signal: options.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ ...payload, ...provider.extra, model: provider.model, messages, response_format: { type: 'json_object' } }),
      })
    } catch { fail(provider.label + '暂时无法连接，请检查网络。') }
    if (response.status === 401 || response.status === 403) fail(provider.label + '拒绝访问，请检查 API 密钥和模型权限。')
    if (response.status === 429) fail(provider.label + '达到调用限制，请检查额度或稍后重试。')
    if (!response.ok) fail(provider.label + '调用失败（HTTP ' + response.status + '）。')
    return response
  }

  async function probe(name, key) {
    const result = await localJson(model(name), '只输出 JSON 对象 {"ok":true}。', '测试日序连接', modeSchema,
      (_url, options) => request(name, key, options), 18000, 'rixu_connection')
    if (result?.ok !== true) fail('模型没有返回有效的测试结果。')
    return name
  }
  async function findAvailable(keys, preferred) {
    const candidates = [...new Set([preferred, ...supported])].filter((name) => Object.hasOwn(keys, name))
    if (!candidates.length) fail('请先分别配置要使用的 API 密钥。')
    let error
    for (const name of candidates) {
      try { return await probe(name, keys[name]) } catch (failure) { error ??= failure }
    }
    throw error
  }
  async function persist(next) {
    await vault.save(next)
    config = next
  }

  return {
    model, status,
    request: (_url, options) => request(config.active, config.keys[config.active], options),
    async connect() {
      if (!config.active) return { state: 'disabled' }
      const active = config.mode === 'auto' ? await findAvailable(config.keys, config.active) : await probe(config.active, config.keys[config.active])
      if (active !== config.active && config.mode === 'auto') await persist({ ...config, active })
      return { state: 'online', name: providers[active].model }
    },
    async configure(data) {
      if (!vault) fail('设备无法保存 API 密钥。')
      if (data.clear === true) {
        const keys = { ...config.keys }
        if (!data.provider || data.provider === 'auto') { await vault.clear(); config = { keys: {}, mode: '', active: '' } }
        else {
          if (!supported.includes(data.provider)) fail('请选择受支持的模型服务。')
          delete keys[data.provider]
          const active = Object.hasOwn(keys, config.active) ? config.active : Object.keys(keys)[0] ?? ''
          await persist({ keys, mode: active, active })
        }
        return status()
      }
      if (data.provider === 'auto') {
        if (data.apiKey) fail('自动选择使用已分别保存的服务密钥，请先选择服务完成配置。')
        const active = await findAvailable(config.keys, config.active)
        await persist({ ...config, mode: 'auto', active })
        return status()
      }
      if (!supported.includes(data.provider)) fail('请选择受支持的模型服务。')
      const key = data.apiKey ? words(data.apiKey, 'API 密钥', 512) : config.keys[data.provider]
      if (!validKey(key)) fail('请输入有效的 API 密钥。')
      await probe(data.provider, key)
      await persist({ keys: { ...config.keys, [data.provider]: key }, mode: data.provider, active: data.provider })
      return status()
    },
    bailianKey: () => config.keys.qwen ?? null,
  }
}
