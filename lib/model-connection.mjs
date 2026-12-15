import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { fail } from './core.mjs'

const runFile = promisify(execFile)
async function runLmStudio(args, timeout) {
  const installed = join(homedir(), '.lmstudio', 'bin', process.platform === 'win32' ? 'lms.exe' : 'lms')
  const executable = existsSync(installed) ? installed : 'lms'
  try {
    await runFile(executable, args, { timeout, windowsHide: true })
  } catch (error) {
    if (error.code === 'ENOENT') fail('未找到 LM Studio 的 lms 工具。请打开 LM Studio 的 Developer 页面并手动启动服务。')
    if (args[0] === 'load') fail('LM Studio 未能加载模型。请在 LM Studio 检查模型和可用内存后重连。')
    fail('LM Studio 未能启动本地服务。请在 Developer 页面确认服务端口后重连。')
  }
}

export function createModelConnection(transport = fetch, run = runLmStudio) {
  const pending = new Map()

  async function catalog(model) {
    const route = model.autoStart ? '/api/v1/models' : model.protocol === 'ollama' ? '/api/tags' : '/v1/models'
    let response
    try {
      response = await transport(model.address + route, { redirect: 'error', signal: AbortSignal.timeout(2500) })
    } catch (error) {
      if (error.cause?.code === 'ECONNREFUSED') return null
      fail('本地模型服务没有响应。请检查服务、端口和监听地址。')
    }
    if (response.status === 401 || response.status === 403) fail('本地模型服务拒绝访问。请核对 LM Studio 的 API 鉴权设置。')
    if (!response.ok) fail('无法获取本地模型列表（HTTP ' + response.status + '）。请检查服务协议和 API 地址。')
    const data = await response.json().catch(() => null)
    const items = model.autoStart || model.protocol === 'ollama' ? data?.models : data?.data
    if (!Array.isArray(items)) fail('此端口没有返回有效的模型列表。请检查本地服务地址。')
    return items
  }

  async function establish(model) {
    let items = await catalog(model)
    if (!items && model.autoStart) {
      const endpoint = new URL(model.address)
      const host = endpoint.hostname === '[::1]' ? '::1' : '127.0.0.1'
      await run(['server', 'start', '--bind', host, '--port', endpoint.port || '80'], 45000)
      for (let attempt = 0; attempt < 12 && !items; attempt++) {
        items = await catalog(model)
        if (!items) await delay(250)
      }
    }
    if (!items) {
      const start = model.protocol === 'ollama' ? '请启动 Ollama' : '请启动本地服务（LM Studio 可在 Developer 页面启动）'
      fail('本地模型服务未启动。' + start + '后点「重新连接」。')
    }
    if (!model.autoStart) {
      const found = model.protocol === 'ollama'
        ? items.some((item) => item.name === model.name || item.name === model.name + ':latest')
        : items.some((item) => item.id === model.name)
      if (!found) fail('本地服务已在线，但未找到模型「' + model.name + '」。请加载模型或核对模型标识。')
      return { state: 'online', name: model.name }
    }

    const isLoaded = (list) => list.some((item) => item.loaded_instances?.some((instance) => instance.id === model.name))
    if (!isLoaded(items)) {
      const key = model.name.replace(/:\d+$/, '')
      if (!items.some((item) => item.key === key && item.type === 'llm')) {
        fail('LM Studio 已在线，但找不到已下载的模型「' + key + '」。请核对模型标识。')
      }
      await run(['load', key, '--identifier', model.name], 120000)
      items = await catalog(model)
      if (!items || !isLoaded(items)) fail('LM Studio 已启动，但配置的模型尚未就绪。请在 Developer 页面检查加载状态后重连。')
    }
    return { state: 'online', name: model.name }
  }

  return {
    async list(model) {
      const items = await catalog({ ...model, autoStart: false })
      if (!items) fail('本地模型服务未启动。请先启动服务，再获取模型列表。')
      const names = items.map((item) => model.protocol === 'ollama' ? item?.name : item?.id)
        .filter((name) => typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 150)
      return [...new Set(names)]
    },
    connect(model) {
      if (!model.enabled) return Promise.resolve({ state: 'disabled' })
      const key = JSON.stringify([model.protocol, model.address, model.name, model.autoStart])
      if (!pending.has(key)) {
        pending.set(key, establish(model).finally(() => pending.delete(key)))
      }
      return pending.get(key)
    },
  }
}
