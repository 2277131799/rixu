import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { encryptedFile } from '../lib/device-vault.mjs'
import { createWorkspaceSync } from '../lib/workspace-sync.mjs'
import { createCloudModel } from '../lib/cloud-model.mjs'

test('automatic login persists encrypted refresh rotation without extending 30 days', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rixu-session-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'session.enc')
  const key = randomBytes(32)
  const vault = encryptedFile(file, key)
  const day = 86400000
  const started = Date.UTC(2026, 11, 20)
  let time = started
  let snapshot
  let logins = 0
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'test@example.com' }
  const transport = async (source, options) => {
    const url = new URL(source)
    if (url.searchParams.get('grant_type') === 'password') {
      logins++
      return Response.json({ user, access_token: 'initial-access', refresh_token: 'initial-refresh', expires_in: 3600 })
    }
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      assert.equal(JSON.parse(options.body).refresh_token, 'initial-refresh')
      return Response.json({ user, access_token: 'rotated-access', refresh_token: 'rotated-refresh', expires_in: 3600 })
    }
    if (options.method === 'POST') { snapshot = JSON.parse(options.body); return Response.json([]) }
    return Response.json(snapshot ? [snapshot] : [])
  }
  const create = () => createWorkspaceSync(join(dir, 'workspace.json'), transport, '', {
    SUPABASE_URL: 'https://testproject.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }, { vault, now: () => time })
  const first = create()
  assert.equal((await first.action({ action: 'login', email: user.email, password: 'synthetic-password' })).sessionSaved, true)
  assert.doesNotMatch((await readFile(file)).toString('utf8'), /synthetic-password|initial-refresh|test@example/)
  await assert.rejects(encryptedFile(file, randomBytes(32)).read())
  time += day * 29
  const reopened = create()
  await reopened.restore()
  assert.equal(reopened.state().email, user.email)
  await reopened.action({ action: 'sync' })
  assert.equal(logins, 1)
  const rotated = await vault.read()
  assert.equal(rotated.refresh_token, 'rotated-refresh')
  assert.equal(rotated.until, started + day * 30)
  time += day
  const expired = create()
  await expired.restore()
  assert.equal(expired.state().email, '')
  assert.equal(await vault.read(), null)
})

test('mobile cloud model routes credentials only to the selected HTTPS provider', async () => {
  let saved
  const vault = { read: async () => saved, save: async (value) => { saved = value }, clear: async () => { saved = null } }
  const model = await createCloudModel(vault, async (url, options) => {
    assert.equal(url, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')
    assert.equal(options.headers.Authorization, 'Bearer sk-example-private')
    assert.equal(options.redirect, 'error')
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'qwen-plus')
    assert.deepEqual(body.response_format, { type: 'json_object' })
    return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] })
  })
  const status = await model.configure({ provider: 'qwen', apiKey: 'sk-example-private' })
  assert.equal(model.bailianKey(), 'sk-example-private')
  assert.equal(status.configured, true)
  assert.doesNotMatch(JSON.stringify(status), /sk-example-private/)
  await model.configure({ clear: true })
  assert.equal(model.model().enabled, false)
  assert.equal(model.bailianKey(), null)
})
