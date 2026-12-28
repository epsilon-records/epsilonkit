import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  defaultPaths,
  keyStore,
  renewKey,
  runOnce,
  storeKey,
  unitFiles,
  withLock
} from './slack-bot-names-auto.mjs'
import { slackClient } from './slack-bot-names.mjs'

let dir
let events
let apps
let live
let bots
let clock
let cryptFails

const bot = (name, appId) => ({ name, slack: { appId, teamId: 'T1' } })
const manifest = (name) => ({
  display_information: { name },
  features: { bot_user: { display_name: name } }
})

// Slack as its docs describe it: each refresh token works once, and brings the next.
async function mockSlack(url, { headers, body }) {
  const method = url.split('/').at(-1)
  events.push(method)
  const answer = (value) => new Response(JSON.stringify(value))
  if (method === 'tooling.tokens.rotate') {
    if (new URLSearchParams(body).get('refresh_token') !== `xoxe-${live}`) {
      return answer({ ok: false, error: 'invalid_refresh_token' })
    }
    live++
    return answer({
      ok: true,
      token: `xoxe.xoxp-${live}`,
      refresh_token: `xoxe-${live}`,
      team_id: 'T1'
    })
  }
  if (headers.Authorization !== `Bearer xoxe.xoxp-${live}`) {
    return answer({ ok: false, error: 'token_expired' })
  }
  const input = JSON.parse(body)
  if (!apps[input.app_id]) {
    return answer({ ok: false, error: 'app_not_found' })
  }
  if (method === 'apps.manifest.update') {
    apps[input.app_id] = JSON.parse(input.manifest)
  }
  return answer({ ok: true, manifest: apps[input.app_id] })
}

// Reversible and unlike the input, so a plain-text key on disk would show.
const crypt = (action, input) => {
  if (action === 'encrypt') {
    if (cryptFails) {
      throw new Error('No space left')
    }
    events.push('save')
    return Buffer.from(Buffer.from(input).toString('base64'))
  }
  return Buffer.from(input.toString(), 'base64')
}

const shared = () => ({
  dir,
  backups: join(dir, 'backups'),
  bots: () => bots,
  key: keyStore(dir, crypt),
  slack: (token, options) => slackClient(token, { fetch: mockSlack, ...options }),
  log: () => {},
  wait: async () => {},
  now: () => clock
})
const setUp = (typed = 'xoxe-1') => withLock(dir, () => storeKey({ ...shared(), typed }))
const run = () => runOnce(shared())
const state = () => JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'slack-names-auto-'))
  events = []
  live = 1
  clock = Date.UTC(2027, 0, 1)
  cryptFails = false
  apps = { A1: manifest('Pepper Quill'), A2: manifest('rune-voss-engineer') }
  bots = [bot('Pepper Quill (Personal Assistant)', 'A1')]
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it('stores a proven key privately and encrypted, never the typed one', async () => {
  await setUp()
  expect(keyStore(dir, crypt).load()).toBe('xoxe-2')
  expect(readFileSync(join(dir, 'key.cred'), 'utf8')).not.toContain('xoxe')
  expect(statSync(join(dir, 'key.cred')).mode & 0o777).toBe(0o600)
})

it('refuses the wrong kind of token, and keeps no key that cannot reach the bots', async () => {
  await expect(setUp('xoxe.xoxp-1')).rejects.toThrow('That is the access token')
  apps = {}
  await expect(setUp()).rejects.toThrow('app_not_found')
  expect(existsSync(join(dir, 'key.cred'))).toBe(false)
})

it('names a new bot once, and leaves Slack alone when nothing is new', async () => {
  await setUp()
  expect(await run()).toBe(true)
  events = []
  expect(await run()).toBe(true)
  expect(events).toEqual([])

  bots.push(bot('Rune Voss (Engineer)', 'A2'))
  expect(await run()).toBe(true)
  expect(apps.A2).toEqual(manifest('Rune Voss'))
  expect(events.filter((event) => event === 'tooling.tokens.rotate')).toHaveLength(1)
  events = []
  await run()
  expect(events).toEqual([])
})

it('saves the renewed key before using it', async () => {
  await setUp()
  events = []
  await run()
  expect(events.slice(0, 4)).toEqual([
    'save',
    'tooling.tokens.rotate',
    'save',
    'apps.manifest.export'
  ])
})

it('does not spend the key when it could not save the next one', async () => {
  await setUp()
  events = []
  cryptFails = true
  await expect(run()).rejects.toThrow('No space left')
  expect(events).toEqual([])
  cryptFails = false
  expect(await run()).toBe(true)
})

it('stops contacting Slack once the key is dead', async () => {
  await setUp()
  live = 50
  await expect(run()).rejects.toThrow('invalid_refresh_token')
  events = []
  expect(await run()).toBe(false)
  expect(events).toEqual([])
})

it('retries one bad app a day later, not every run', async () => {
  await setUp()
  bots.push(bot('Ada Vale', 'GONE'))
  expect(await run()).toBe(false)
  expect(state().done).toEqual({ A1: 'Pepper Quill' })
  events = []
  expect(await run()).toBe(true)
  expect(events).toEqual([])
  clock += 25 * 60 * 60 * 1000
  apps.GONE = manifest('ada')
  expect(await run()).toBe(true)
  expect(state().failed).toEqual({})
})

it('never lets two runs renew at once', async () => {
  await setUp()
  const key = keyStore(dir, crypt)
  const renew = () =>
    withLock(dir, () => renewKey(key, slackClient(null, { fetch: mockSlack, form: true })))
  const [first, second] = await Promise.all([renew(), renew()])
  expect(first.value.token).toBe('xoxe.xoxp-3')
  expect(second).toEqual({ busy: true })
  expect((await renew()).value.token).toBe('xoxe.xoxp-4')
})

it('writes units that hold no key and take only plain values', () => {
  const paths = defaultPaths('/home/someone')
  const units = unitFiles(paths, { node: '/usr/bin/node', notify: 'bot-1' })
  expect(Object.keys(units)).toHaveLength(3)
  expect(Object.values(units).join('')).not.toContain('xoxe')
  expect(() => unitFiles(paths, { node: '/usr/bin/node', notify: 'x"\nExecStart=y' })).toThrow()
})
