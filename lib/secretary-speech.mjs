import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { fail, words } from './core.mjs'

const run = promisify(execFile)
const style = '用甜美自然的成年女声，像微笑着向同事打招呼。句子连贯，称呼后轻停。只朗读原文。'

export function createSecretarySpeech(roots, synthesize = run) {
  const pack = process.platform === 'win32' && roots.map((root) => resolve(root, 'Serena')).find((root) =>
    ['speech.exe', 'speech.dll', 'model.gguf'].every((name) => existsSync(join(root, name))))
  let pending = Promise.resolve()

  return {
    available: Boolean(pack),
    speak(value, cancellation) {
      if (!pack) fail('当前安装缺少 Serena 离线语音包。')
      const text = words(value, '朗读文字', 600)
      const operation = pending.then(async () => {
        cancellation.throwIfAborted()
        const signal = AbortSignal.any([cancellation, AbortSignal.timeout(120000)])
        try {
          const { stdout } = await synthesize(join(pack, 'speech.exe'), [
            'tts', 'model.gguf', '--device', 'cpu', '--threads', '4', '--voice', 'serena', '--language', 'zh',
            '--instructions', style, '-o', '-', '--', text,
          ], { cwd: pack, windowsHide: true, encoding: 'buffer', maxBuffer: 10 * 1024 * 1024, signal })
          if (stdout.length >= 44 && stdout.toString('ascii', 0, 4) === 'RIFF' && stdout.toString('ascii', 8, 12) === 'WAVE') {
            // With a non-seekable output the engine leaves the RIFF and data sizes open-ended.
            for (let offset = 12; offset + 8 <= stdout.length;) {
              if (stdout.toString('ascii', offset, offset + 4) === 'data') {
                stdout.writeUInt32LE(stdout.length - 8, 4)
                stdout.writeUInt32LE(stdout.length - offset - 8, offset + 4)
                if (stdout.length > offset + 8) return stdout
                break
              }
              const size = stdout.readUInt32LE(offset + 4)
              offset += 8 + size + (size % 2)
            }
          }
        } catch (error) {
          if (cancellation.aborted) throw error
          if (signal.aborted) fail('Serena 合成超时。')
        }
        fail('Serena 暂时无法生成语音。')
      })
      pending = operation.catch(() => {})
      return operation
    },
  }
}
