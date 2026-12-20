import { fail, words } from './core.mjs'
import { localJson, modelDefaults } from './local-model.mjs'

const providers = {
  qwen: { label: '阿里云百炼（通义千问）', model: 'qwen-plus', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', extra: { enable_thinking: false } },
  deepseek: { label: 'DeepSeek', model: 'deepseek-flash', endpoint: 'https://api.deepseek.com/chat/completions', extra: { thinking: { type: 'disabled' } } },
  openai: { label: 'OpenAI', model: 'gpt-4.1-mini', endpoint: 'https://api.openai.com/v1/chat/completions' },
}

export async function createCloudModel(vault, transport = fetch) {
  let config = null
  try {
    const saved = await vault?.read()
    if (saved && Object.hasOwn(providers, saved.provider) && typeof saved.key === 'string') config = saved
  } catch { /* A device restore may invalidate its previous Keystore key. */ }

  const status = () => ({ provider: config?.provider ?? 'qwen', configured: !!config, options: Object.entries(providers).map(([id, provider]) => [id, provider.label]) })
  const model = (settings = config) => ({ ...modelDefaults, enabled: !!settings, name: settings ? providers[settings.provider].model : '' })

  function request(settings, options) {
    if (!settings) fail('请在秘书设置中连接外部大模型。')
    const provider = providers[settings.provider]
    const payload = JSON.parse(options.body)
    const schema = payload.response_format?.json_schema?.schema
    const messages = [...payload.messages, { role: 'user', content: '仅返回一个 JSON 对象。必须符合以下 JSON Schema：' + JSON.stringify(schema) }]
    return transport(provider.endpoint, {
      method: 'POST', redirect: 'error', signal: options.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.key },
      body: JSON.stringify({ ...payload, ...provider.extra, model: provider.model, messages, response_format: { type: 'json_object' } }),
    })
  }

  return {
    model, status,
    request: (_url, options) => request(config, options),
    async configure(data) {
      if (!vault) fail('设备无法保存 API 密钥。')
      if (data.clear === true) { await vault.clear(); config = null; return status() }
      if (typeof data.provider !== 'string' || !Object.hasOwn(providers, data.provider)) fail('请选择受支持的模型服务。')
      const key = words(data.apiKey, 'API 密钥', 512)
      if (key.length < 10 || !/^[A-Za-z0-9_.-]+$/.test(key)) fail('API 密钥格式无效。')
      const next = { provider: data.provider, key }
      const result = await localJson(model(next), '只输出 JSON 对象 {"ok":true}。', '测试日序连接', {
        type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false,
      }, (_url, options) => request(next, options), 18000, 'rixu_connection')
      if (result?.ok !== true) fail('模型没有返回有效的测试结果。')
      await vault.save(next)
      config = next
      return status()
    },
    bailianKey: () => config?.provider === 'qwen' ? config.key : null,
  }
}
