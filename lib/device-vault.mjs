import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'

const dpapiScript = Buffer.from(`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$operation=[Console]::ReadLine()
$bytes=[Convert]::FromBase64String([Console]::ReadLine())
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
if ($operation -eq 'protect') { $output=[Security.Cryptography.ProtectedData]::Protect($bytes,$null,$scope) }
else { $output=[Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,$scope) }
[Console]::Write([Convert]::ToBase64String($output))
`, 'utf16le').toString('base64')

function protectForWindows(operation, bytes) {
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', dpapiScript], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], signal: AbortSignal.timeout(10000),
    })
    let output = ''
    child.stdout.setEncoding('ascii').on('data', (chunk) => { output += chunk })
    child.once('error', reject)
    child.once('close', (code) => {
      if (code === 0 && /^[A-Za-z0-9+/=]+$/.test(output)) resolve(Buffer.from(output, 'base64'))
      else reject(new Error('无法使用 Windows 用户凭据存储。'))
    })
    child.stdin.on('error', () => {})
    child.stdin.end(`${operation}\n${bytes.toString('base64')}\n`)
  })
}

async function windowsKey(directory) {
  const wrapped = join(directory, 'device-key.dpapi')
  try { return await protectForWindows('unprotect', await readFile(wrapped)) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const key = randomBytes(32)
  const protectedKey = await protectForWindows('protect', key)
  await mkdir(directory, { recursive: true })
  try { await writeFile(wrapped, protectedKey, { flag: 'wx', mode: 0o600 }); return key }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    return protectForWindows('unprotect', await readFile(wrapped))
  }
}

export function encryptedFile(file, key) {
  const aad = Buffer.from('Rixu device vault v1: ' + basename(file))
  return {
    async read() {
      let envelope
      try { envelope = await readFile(file) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
      if (envelope.length < 29 || envelope[0] !== 1) throw new Error('凭据文件格式无效。')
      const cipher = createDecipheriv('aes-256-gcm', key, envelope.subarray(1, 13))
      cipher.setAAD(aad)
      cipher.setAuthTag(envelope.subarray(13, 29))
      return JSON.parse(Buffer.concat([cipher.update(envelope.subarray(29)), cipher.final()]).toString('utf8'))
    },
    async save(value) {
      const nonce = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, nonce)
      cipher.setAAD(aad)
      const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
      const temporary = file + '.tmp'
      await writeFile(temporary, Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), data]), { mode: 0o600 })
      await rename(temporary, file)
    },
    clear: () => rm(file, { force: true }),
  }
}

export async function openDeviceVault(directory, injectedKey) {
  try {
    const key = injectedKey ? Buffer.from(injectedKey, 'base64') : process.platform === 'win32' ? await windowsKey(directory) : null
    if (!key || key.length !== 32) return null
    await mkdir(directory, { recursive: true })
    return (name) => encryptedFile(join(directory, name + '.enc'), key)
  } catch { return null }
}
