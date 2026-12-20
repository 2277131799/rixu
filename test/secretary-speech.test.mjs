import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSecretarySpeech } from '../lib/secretary-speech.mjs'

test('Serena receives the full greeting and returns seekable WAV sizes', { skip: process.platform !== 'win32' }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'rixu-serena-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const pack = join(root, 'Serena')
  await mkdir(pack)
  await Promise.all(['speech.exe', 'speech.dll', 'model.gguf'].map((name) => writeFile(join(pack, name), '')))
  const text = '老板，明天中午有考试。'
  const speech = createSecretarySpeech([root], async (exe, args, options) => {
    assert.equal(exe, join(pack, 'speech.exe'))
    assert.equal(args[args.indexOf('--voice') + 1], 'serena')
    assert.equal(args.at(-1), text)
    assert.equal(options.encoding, 'buffer')
    const wav = Buffer.alloc(48)
    wav.write('RIFF', 0)
    wav.writeUInt32LE(0xffffffff, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.write('data', 36)
    wav.writeUInt32LE(0xffffffff, 40)
    return { stdout: wav }
  })
  assert.equal(speech.available, true)
  const wave = await speech.speak(text, new AbortController().signal)
  assert.equal(wave.readUInt32LE(4), 40)
  assert.equal(wave.readUInt32LE(40), 4)
  const canceled = new AbortController()
  canceled.abort()
  await assert.rejects(speech.speak(text, canceled.signal), { name: 'AbortError' })
})
