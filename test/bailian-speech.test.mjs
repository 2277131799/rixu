import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBailianSpeech } from '../lib/bailian-speech.mjs'

const wav = Buffer.from('524946462600000057415645666d74201000000001000100c05d000080bb00000200100064617461020000000000', 'hex')
const signal = new AbortController().signal

test('Serena accepts inline WAVE and a separately saved key works with another assistant model', async () => {
  let saved
  const vault = { read: async () => saved, save: async (data) => { saved = data }, clear: async () => { saved = null } }
  const transport = async (url, options) => {
    assert.equal(new URL(url).hostname, 'dashscope.aliyuncs.com')
    assert.equal(options.headers.Authorization, 'Bearer sk-synthetic-speech')
    const body = JSON.parse(options.body)
    if (body.model === 'qwen3-asr-flash') {
      assert.equal(body.messages[0].content[0].input_audio.data, `data:audio/wav;base64,${wav.toString('base64')}`)
      return Response.json({ choices: [{ message: { content: [{ text: '明天中午安排学术会议' }] } }] })
    }
    assert.equal(body.input.voice, 'Serena')
    assert.ok(['日序', '老板，会议已经安排好啦。'].includes(body.input.text))
    return Response.json({ output: { audio: { data: wav.toString('base64') } } })
  }
  let service = await createBailianSpeech(vault, () => null, transport)
  assert.equal(service.available, false)
  await service.configure({ apiKey: 'sk-synthetic-speech' })
  service = await createBailianSpeech(vault, () => null, transport)
  assert.deepEqual(service.status(), { available: true, separate: true, reuseModel: false })
  assert.deepEqual(await service.speak('老板，会议已经安排好啦。', signal), wav)
  assert.equal(await service.transcribe(wav, 'audio/wav', signal), '明天中午安排学术会议')
  await service.configure({ clear: true })
  assert.equal(service.available, false)
})

test('Serena downloads signed WAVE over HTTPS without forwarding the API key', async () => {
  const service = await createBailianSpeech(null, () => 'sk-model-test', async (url, options) => {
    if (typeof url === 'string') return Response.json({ output: { audio: { url: 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/sample.wav?Signature=fixture' } } })
    assert.equal(url.protocol, 'https:')
    assert.equal(url.searchParams.get('Signature'), 'fixture')
    assert.equal(options.headers, undefined)
    return new Response(wav)
  })
  assert.deepEqual(await service.speak('老板，有新的安排。', signal), wav)
})
