import { fail, words } from './core.mjs'

const tts = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'
const asr = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
const maxAudio = 10 * 1024 * 1024
export const maxRecording = 1024 * 1024

function pcmWave(samples, rate = 24000, channels = 1) {
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + samples.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * channels * 2, 28)
  header.writeUInt16LE(channels * 2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(samples.length, 40)
  return Buffer.concat([header, samples])
}

function normalizeAudio(bytes) {
  if ((bytes.length > 10 && bytes.toString('ascii', 0, 3) === 'ID3') ||
      (bytes.length > 4 && bytes[0] === 0xff && (bytes[1] & 0xe6) === 0xe2)) return bytes
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return null
  let align
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const start = offset + 8
    const remaining = bytes.length - start
    if (type === 'fmt ' && size >= 16 && size <= remaining) align = bytes.readUInt16LE(start + 12)
    if (type === 'data') {
      const length = !size || size >= 0x7fff0000 ? remaining : size
      if (!align || !length || length > remaining || length % align) return null
      if (size === length && bytes.readUInt32LE(4) === bytes.length - 8) return bytes
      const fixed = Buffer.from(bytes)
      fixed.writeUInt32LE(fixed.length - 8, 4)
      fixed.writeUInt32LE(length, offset + 4)
      return fixed
    }
    offset = start + size + (size % 2)
  }
  return null
}

export const speechType = (bytes) => bytes.toString('ascii', 0, 4) === 'RIFF' ? 'audio/wav' : 'audio/mpeg'

async function collect(response, limit) {
  let size = 0
  const chunks = []
  for await (const chunk of response.body ?? []) {
    size += chunk.length
    if (size > limit) fail('Serena 音频超过大小限制。')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function checkBailian(status, code) {
  if (status === 401 || status === 403) fail('百炼拒绝了语音请求，请确认密钥地域和 Qwen3-TTS-Flash 权限。')
  if (status === 429) fail('百炼语音达到调用限制，请稍后重试或检查配额。')
  if (status >= 400 || code) fail('百炼语音合成失败，请检查模型权限和额度。')
}

export async function createBailianSpeech(vault, modelKey = () => null, transport = fetch) {
  let saved = null
  try { saved = (await vault?.read())?.key ?? null } catch { /* The old device key may no longer be usable. */ }
  const key = () => saved || modelKey()
  const status = () => ({ available: !!key(), separate: !!saved, reuseModel: !!modelKey() })
  const send = (endpoint, apiKey, data, signal, stream = false) => transport(endpoint, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey, ...(stream && { 'X-DashScope-SSE': 'enable' }) }, body: JSON.stringify(data),
  })
  const requireKey = () => key() || fail('请先在秘书设置中连接百炼语音。')

  async function synthesize(text, apiKey, signal) {
    const payload = { model: 'qwen3-tts-flash', input: { text, voice: 'Serena', language_type: 'Chinese' } }
    const response = await send(tts, apiKey, payload, signal)
    checkBailian(response.status)
    const result = await response.json()
    checkBailian(200, result.code)
    const audio = result.output?.audio
    if (typeof audio?.data === 'string' && audio.data.length <= Math.ceil(maxAudio / 3) * 4) {
      const data = normalizeAudio(Buffer.from(audio.data, 'base64'))
      if (data) return data
    }
    if (audio?.url) {
      const url = URL.parse(audio.url)
      if (!url || !['http:', 'https:'].includes(url.protocol) || !/^[a-z0-9-]+\.oss-cn-beijing\.aliyuncs\.com$/i.test(url.hostname) || url.username || url.password || url.port) fail('百炼返回的音频地址无效。')
      url.protocol = 'https:'
      const download = await transport(url, { redirect: 'error', signal })
      const data = download.ok && normalizeAudio(await collect(download, maxAudio))
      if (data) return data
    }
    // Bailian's streaming format is mono 24 kHz, signed 16-bit PCM.
    const streamed = await send(tts, apiKey, payload, signal, true)
    checkBailian(streamed.status)
    if (!streamed.headers.get('content-type')?.includes('text/event-stream')) fail('百炼未返回可播放的 Serena 音频。')
    const events = (await collect(streamed, 16 * 1024 * 1024)).toString('utf8')
    const parts = []
    let length = 0
    let complete = false
    for (const line of events.split(/\r?\n/)) {
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') { complete = true; continue }
      const event = JSON.parse(data)
      checkBailian(200, event.code)
      const part = event.output?.audio?.data
      if (part) {
        const pcm = Buffer.from(part, 'base64')
        length += pcm.length
        if (length > maxAudio) fail('Serena 音频超过大小限制。')
        parts.push(pcm)
      }
      if (event.output?.finish_reason === 'stop') complete = true
    }
    if (!complete || !length || length % 2) fail('百炼返回的 Serena 音频不完整。')
    return pcmWave(Buffer.concat(parts))
  }

  async function speak(text, apiKey, cancellation) {
    const signal = AbortSignal.any([cancellation, AbortSignal.timeout(25000)])
    try { return await synthesize(text, apiKey, signal) }
    catch (error) {
      if (error.status || cancellation.aborted) throw error
      fail(signal.aborted ? 'Serena 合成超时。' : '暂时无法连接百炼 Serena。')
    }
  }

  return {
    status,
    async configure(data) {
      if (!vault) fail('此设备无法保存百炼 API 密钥。')
      if (data.clear === true) { await vault.clear(); saved = null; return status() }
      if (!data.apiKey && key()) { await speak('日序语音已连接', key(), new AbortController().signal); return status() }
      const next = words(data.apiKey, '百炼 API 密钥', 512)
      if (next.length < 10 || !/^[A-Za-z0-9_.-]+$/.test(next)) fail('API 密钥格式无效。')
      await speak('日序', next, new AbortController().signal)
      await vault.save({ key: next })
      saved = next
      return status()
    },
    get available() { return !!key() },
    speak: (value, cancellation) => speak(words(value, '朗读文字', 600), requireKey(), cancellation),
    async transcribe(bytes, type, cancellation) {
      const apiKey = requireKey()
      if (!bytes.length || bytes.length > maxRecording || !['audio/webm', 'audio/ogg', 'audio/wav', 'audio/mp4'].includes(type)) fail('录音格式无效或超出长度限制。')
      const signal = AbortSignal.any([cancellation, AbortSignal.timeout(25000)])
      try {
        const result = await send(asr, apiKey, { model: 'qwen3-asr-flash', stream: false, messages: [
          { role: 'user', content: [{ type: 'input_audio', input_audio: { data: `data:${type};base64,${bytes.toString('base64')}` } }] },
        ] }, signal)
        if (!result.ok) fail('百炼语音识别失败，请检查 API 密钥和语音服务额度。')
        const content = (await result.json()).choices?.[0]?.message?.content
        const text = typeof content === 'string' ? content : Array.isArray(content) ? content.map((item) => item?.text ?? '').join('') : ''
        if (!text.trim()) fail('没有识别到语音，请再试一次。')
        return text.trim().slice(0, 300)
      } catch (error) {
        if (error.status || cancellation.aborted) throw error
        fail(signal.aborted ? '语音识别超时，请重试。' : '暂时无法连接百炼语音识别。')
      }
    },
  }
}
