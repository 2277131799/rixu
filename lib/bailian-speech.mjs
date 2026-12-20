import { fail, words } from './core.mjs'

const tts = 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation'
const asr = 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'
const maxAudio = 10 * 1024 * 1024
export const maxRecording = 1024 * 1024

function isWave(buffer) {
  if (buffer.length < 44 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') return false
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const size = buffer.readUInt32LE(offset + 4)
    if (buffer.toString('ascii', offset, offset + 4) === 'data') return size > 0 && size <= buffer.length - offset - 8
    offset += 8 + size + (size % 2)
  }
  return false
}

export async function createBailianSpeech(vault, modelKey = () => null, transport = fetch) {
  let saved = null
  try { saved = (await vault?.read())?.key ?? null } catch { /* The old device key may no longer be usable. */ }
  const key = () => saved || modelKey()
  const status = () => ({ available: !!key(), separate: !!saved, reuseModel: !!modelKey() })
  const send = (endpoint, apiKey, data, signal) => transport(endpoint, {
    method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey }, body: JSON.stringify(data),
  })
  const requireKey = () => key() || fail('请先在秘书设置中连接百炼语音。')

  async function synthesize(text, apiKey, signal) {
    const response = await send(tts, apiKey, { model: 'qwen3-tts-flash', input: { text, voice: 'Serena', language_type: 'Chinese' } }, signal)
    if (!response.ok) fail('百炼未能合成 Serena，请检查 API 密钥和语音服务额度。')
    const result = (await response.json()).output?.audio
    if (result?.data && result.data.length <= Math.ceil(maxAudio / 3) * 4) {
      const wav = Buffer.from(result.data, 'base64')
      if (wav.length <= maxAudio && isWave(wav)) return wav
    }
    if (!result?.url) fail('百炼未返回 Serena 音频，请检查语音服务是否已开通。')
    const url = URL.parse(result.url)
    if (!url || !['http:', 'https:'].includes(url.protocol) || !/^[a-z0-9-]+\.oss-cn-beijing\.aliyuncs\.com$/i.test(url.hostname) || url.username || url.password || url.port) fail('百炼返回的音频地址无效。')
    url.protocol = 'https:'
    const audio = await transport(url, { redirect: 'error', signal })
    if (!audio.ok || !audio.body) fail('无法下载 Serena 音频。')
    const chunks = []
    let length = 0
    for await (const chunk of audio.body) {
      length += chunk.length
      if (length > maxAudio) fail('Serena 音频超过大小限制。')
      chunks.push(chunk)
    }
    const wav = Buffer.concat(chunks)
    if (!isWave(wav)) fail('Serena 音频格式无效。')
    return wav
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
