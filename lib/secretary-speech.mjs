import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fail, words } from './core.mjs'

export const voiceSample = '老板，今天的安排已经整理好啦'
export const serenaStyle = '用甜美自然的年轻成年女声，像微笑着向同事打招呼。老板之后轻停半拍，马上连贯说完，句尾的啦轻柔。不添加台词。'
const shanghaiStyles = {
  soft: { label: '温柔', instruction: '请用上海话说，语气温柔。' },
  bright: { label: '轻快', instruction: '请用上海话说，语气轻快。' },
}

const voices = {
  Serena: { label: 'Serena · 温柔普通话', language: 'Chinese' },
  Kiki: { label: 'Kiki · 粤语女声', language: 'Auto' },
  Seren: { label: 'Seren · 轻柔舒缓', language: 'Chinese' },
  Bellona: { label: 'Bellona · 清亮有力', language: 'Chinese' },
  Mia: { label: 'Mia · 柔和清甜', language: 'Chinese' },
  Katerina: { label: 'Katerina · 成熟有节奏', language: 'Chinese' },
  Shanghai: { label: '沪语女声 · 离线包' },
}
const regions = ['cn-beijing', 'ap-southeast-1']
const voiceLimit = 10 * 1024 * 1024
const run = promisify(execFile)

function isWave(buffer) {
  return buffer.length >= 44 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE'
}

function audioUrl(value) {
  let url
  try { url = new URL(value) } catch { fail('百炼没有返回可用的音频。') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || !/^[a-z0-9-]+\.oss-(?:cn-beijing|ap-southeast-1)\.aliyuncs\.com$/i.test(url.hostname)) fail('百炼返回了无法验证的音频地址。')
  url.protocol = 'https:'
  return url
}

async function cloudSpeech(text, voice, cloud, signal, transport) {
  if (!cloud.apiKey || !cloud.workspace) fail('请在秘书设置中填写阿里云百炼的工作空间 ID 和 API Key。')
  if (Array.from(text).length > 600) fail('百炼单次朗读最多支持 600 个字符。')
  const endpoint = `https://${cloud.workspace}.${cloud.region}.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation`
  try {
    const synthesis = await transport(endpoint, {
      method: 'POST', redirect: 'error', signal,
      headers: { Authorization: 'Bearer ' + cloud.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'qwen3-tts-flash', input: { text, voice, language_type: voices[voice].language } }),
    })
    if (!synthesis.ok) {
      if ([401, 403].includes(synthesis.status)) fail('百炼鉴权失败，请核对 API Key、工作空间和地域。')
      if (synthesis.status === 429) fail('百炼调用受限，请检查用量或稍后重试。')
      fail(`百炼语音暂时不可用（${synthesis.status}）。`)
    }
    const { output } = await synthesis.json()
    const audio = await transport(audioUrl(output?.audio?.url), { redirect: 'error', signal })
    if (!audio.ok || !audio.body || Number(audio.headers.get('content-length')) > voiceLimit) fail('无法读取百炼音频。')
    const chunks = []
    let size = 0
    for await (const chunk of audio.body) {
      size += chunk.length
      if (size > voiceLimit) fail('返回的音频超过允许大小。')
      chunks.push(chunk)
    }
    const wav = Buffer.concat(chunks)
    if (!isWave(wav)) fail('百炼返回的音频格式不受支持。')
    return wav
  } catch (error) {
    if (error.status || signal.aborted) throw error
    fail('无法连接阿里云百炼语音服务。')
  }
}

function findPack(roots, voice) {
  if (process.platform !== 'win32' || !['Serena', 'Shanghai'].includes(voice)) return null
  const serena = voice === 'Serena'
  for (const path of roots) {
    const root = join(path, serena ? 'Serena' : 'Shanghai')
    const exe = join(root, serena ? 'speech.exe' : 'cosyvoice-cli.exe')
    const model = join(root, 'model.gguf')
    const speaker = serena ? '' : join(root, 'female.gguf')
    if (existsSync(exe) && existsSync(model) && (serena || existsSync(speaker))) return { root, exe, model, speaker }
  }
  return null
}

async function localSpeech(pack, text, voice, style, signal) {
  const temp = await mkdtemp(join(tmpdir(), 'rixu-speech-'))
  try {
    const output = join(temp, 'speech.wav')
    const args = voice === 'Serena'
      ? ['tts', 'model.gguf', '--device', 'cpu', '--threads', '4', '--voice', 'serena', '--language', 'zh', '--instructions', serenaStyle, '-o', output, '--', text]
      : ['--cpu', '--threads', '4', '--model', 'model.gguf', '--prompt-speech', 'female.gguf', '--text', text, '--instruction', shanghaiStyles[style].instruction, '--output', output]
    await run(pack.exe, args, { cwd: pack.root, windowsHide: true, maxBuffer: 1024 * 1024, signal })
    const wav = await readFile(output)
    if (!isWave(wav) || wav.length > voiceLimit) fail('离线语音包没有生成可播放的音频。')
    return wav
  } catch (error) {
    if (error.status || signal.aborted) throw error
    fail('离线语音合成失败，请检查语音包的文件是否完整。')
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
  }
}

export function createSecretarySpeech(workspaceFile, roots = [], transport = fetch, env = process.env) {
  const settingsFile = join(dirname(workspaceFile), 'secretary-speech.json')
  const packRoots = [...roots, join(dirname(workspaceFile), 'voice-packs')]
  const read = async () => {
    try { return JSON.parse(await readFile(settingsFile, 'utf8')) } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return {}
    }
  }
  let pending = Promise.resolve()
  const cloudOf = (settings) => ({
    workspace: settings.workspace || env.DASHSCOPE_WORKSPACE_ID || '',
    region: settings.region || env.DASHSCOPE_REGION || 'cn-beijing',
    apiKey: settings.apiKey || env.DASHSCOPE_API_KEY || '',
  })
  const statusOf = (settings) => {
    const cloud = cloudOf(settings)
    const voice = Object.hasOwn(voices, settings.voice ?? '') ? settings.voice : 'Serena'
    const localSerena = Boolean(findPack(packRoots, 'Serena'))
    const localShanghai = Boolean(findPack(packRoots, 'Shanghai'))
    return {
      voice, options: Object.entries(voices).filter(([id]) => id !== 'Shanghai' || localShanghai || voice === id).map(([id, entry]) => [id, entry.label]),
      region: regions.includes(cloud.region) ? cloud.region : 'cn-beijing', workspace: cloud.workspace,
      hasSavedApiKey: Boolean(settings.apiKey), localSerena, localShanghai,
      shanghaiStyle: settings.shanghaiStyle ?? 'soft',
      shanghaiStyles: Object.entries(shanghaiStyles).map(([id, style]) => [id, style.label]),
    }
  }
  return {
    async status() { return statusOf(await read()) },
    configure(data) {
      const operation = pending.then(async () => {
        const previous = await read()
        if (typeof data.voice !== 'string' || !Object.hasOwn(voices, data.voice)) fail('请选择有效的秘书音色。')
        if (!regions.includes(data.region)) fail('请选择百炼地域。')
        const workspace = words(data.workspace ?? '', '工作空间 ID', 64, true)
        if (workspace && !/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(workspace)) fail('百炼工作空间 ID 的格式无效。')
        const suppliedKey = words(data.apiKey ?? '', '百炼 API Key', 256, true)
        if (suppliedKey && !/^sk-[A-Za-z0-9_-]+$/.test(suppliedKey)) fail('百炼 API Key 的格式无效。')
        const apiKey = data.clearApiKey ? '' : suppliedKey || previous.apiKey || ''
        const shanghaiStyle = data.shanghaiStyle ?? previous.shanghaiStyle ?? 'soft'
        if (!Object.hasOwn(shanghaiStyles, shanghaiStyle)) fail('请选择有效的沪语语气。')
        const settings = { voice: data.voice, region: data.region, workspace, shanghaiStyle, ...(apiKey && { apiKey }) }
        await mkdir(dirname(settingsFile), { recursive: true })
        await writeFile(settingsFile + '.tmp', JSON.stringify(settings), { mode: 0o600 })
        await rename(settingsFile + '.tmp', settingsFile)
        return statusOf(settings)
      })
      pending = operation.catch(() => {})
      return operation
    },
    async synthesize(data, cancellation) {
      const settings = await read()
      const voice = data.previewVoice ?? settings.voice ?? 'Serena'
      if (typeof voice !== 'string' || !Object.hasOwn(voices, voice)) fail('请选择有效的秘书音色。')
      const text = data.previewVoice
        ? voice === 'Kiki' ? '老闆，今日嘅安排已經整理好喇' : voice === 'Shanghai' ? '老板，今朝个安排侪理好哉。' : voiceSample
        : words(data.text, '朗读文字', 600)
      const pack = findPack(packRoots, voice)
      const signal = AbortSignal.any([cancellation, AbortSignal.timeout(pack ? 120000 : 30000)])
      try {
        if (pack) {
          const style = (data.previewVoice && data.shanghaiStyle) || settings.shanghaiStyle || 'soft'
          if (!Object.hasOwn(shanghaiStyles, style)) fail('请选择有效的沪语语气。')
          return await localSpeech(pack, text, voice, style, signal)
        }
        if (voice === 'Shanghai') fail('请先安装沪语离线语音包。')
        const cloud = cloudOf(settings)
        if (!regions.includes(cloud.region) || (cloud.workspace && !/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(cloud.workspace))) fail('百炼工作空间或地域无效。')
        return await cloudSpeech(text, voice, cloud, signal, transport)
      } catch (error) {
        if (signal.aborted && !cancellation.aborted) fail('语音合成超时，请稍后重试。')
        throw error
      }
    },
  }
}
