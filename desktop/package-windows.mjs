import { fileURLToPath } from 'node:url'
import { cp, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { packager } from '@electron/packager'

const root = fileURLToPath(new URL('..', import.meta.url))
const electron = JSON.parse(await readFile(new URL('../node_modules/electron/package.json', import.meta.url), 'utf8'))
const electronZipDir = process.env.RIXU_ELECTRON_ZIP_DIR

const paths = await packager({
  dir: root, out: process.env.RIXU_WINDOWS_OUT || fileURLToPath(new URL('../dist/windows', import.meta.url)),
  name: 'Rixu', executableName: 'Rixu', platform: 'win32', arch: 'x64', electronVersion: electron.version,
  asar: false, overwrite: true,
  ...(electronZipDir && { electronZipDir }),
  ignore: (path) => {
    const name = path.replaceAll('\\', '/').replace(/^\//, '')
    if (!name) return false
    if (name === 'desktop/package-windows.mjs') return true
    if (name.startsWith('supabase/')) return !/^supabase\/(?:project\.json$|schema\.sql$|migrations(?:\/|$))/.test(name)
    return !/^(?:start\.mjs$|package(?:-lock)?\.json$|README\.md$|(?:desktop|public|lib|node_modules|supabase)(?:\/|$))/.test(name)
  },
  win32metadata: { FileDescription: '日序 · 个人生产力助手', ProductName: '日序', InternalName: 'Rixu' },
})
const serena = join(root, 'voice-packs', 'Serena')
const hasSerena = ['speech.exe', 'speech.dll', 'model.gguf'].every((name) => existsSync(join(serena, name)))
for (const path of paths) {
  await cp(join(root, 'README.md'), join(path, 'README.md'))
  if (hasSerena) await cp(serena, join(path, 'voice-packs', 'Serena'), { recursive: true })
  console.log(path)
}
