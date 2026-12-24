import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  changeNames,
  checkToken,
  restoreTarget,
  slackBots,
  slackClient
} from './slack-bot-names.mjs'

const TOKEN = 'xoxe.xoxp-1-mock-token'
let root
let lines
let waits
let apps
let calls
let limitNext

const manifest = (name) => ({
  _metadata: { major_version: 1 },
  display_information: { name, description: 'Kept' },
  features: { bot_user: { display_name: name, always_online: true } },
  oauth_config: { scopes: { bot: ['chat:write'] } },
  settings: { event_subscriptions: { request_url: 'https://example.com/hook' } }
})

// Slack, as its docs describe the two methods.
async function mockSlack(url, { headers, body }) {
  const method = url.split('/').at(-1)
  const input = JSON.parse(body)
  calls.push([method, input.app_id])
  const answer = (value, status = 200, extra = {}) =>
    new Response(JSON.stringify(value), { status, headers: extra })
  if (limitNext > 0) {
    limitNext--
    return answer({ ok: false, error: 'ratelimited' }, 429, { 'retry-after': '7' })
  }
  if (headers.Authorization !== `Bearer ${TOKEN}`) {
    return answer({ ok: false, error: 'invalid_auth' })
  }
  if (!apps[input.app_id]) {
    return answer({ ok: false, error: 'app_not_found' })
  }
  if (method === 'apps.manifest.update') {
    apps[input.app_id] = JSON.parse(input.manifest)
    return answer({ ok: true, app_id: input.app_id, permissions_updated: false })
  }
  return answer({ ok: true, manifest: apps[input.app_id] })
}

const target = (appId, name) => ({ appId, label: name, names: { app: name, display: name } })
const log = (line) => lines.push(line)
const wait = async (ms) => void waits.push(ms)
const run = (targets, apply, { token = TOKEN, dir = 'run' } = {}) =>
  changeNames({
    targets,
    apply,
    log,
    wait,
    call: slackClient(token, { fetch: mockSlack, wait, log }),
    backupDir: join(root, dir)
  })

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'slack-bot-names-'))
  lines = []
  waits = []
  calls = []
  limitNext = 0
  apps = { A1: manifest('pepper-quill-personal-assistant'), A2: manifest('Rune Voss') }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('previews without changing or saving anything', async () => {
  const before = structuredClone(apps)
  const counts = await run([target('A1', 'Pepper Quill'), target('A2', 'Rune Voss')], false)
  expect(counts).toEqual({ right: 1, changed: 0, wouldChange: 1, failed: 0 })
  expect(apps).toEqual(before)
  expect(calls.every(([method]) => method === 'apps.manifest.export')).toBe(true)
  expect(readdirSync(root)).toEqual([])
  expect(lines[0]).toContain('"pepper-quill-personal-assistant"')
  expect(lines[0]).toContain('"Pepper Quill"')
})

it('changes only the two names, after saving the original privately', async () => {
  const original = structuredClone(apps.A1)
  expect(await run([target('A1', 'Pepper Quill')], true)).toMatchObject({ changed: 1, failed: 0 })
  const expected = structuredClone(original)
  expected.display_information.name = 'Pepper Quill'
  expected.features.bot_user.display_name = 'Pepper Quill'
  expect(apps.A1).toEqual(expected)
  const backup = join(root, 'run', 'A1.json')
  expect(JSON.parse(readFileSync(backup, 'utf8')).manifest).toEqual(original)
  expect(statSync(backup).mode & 0o777).toBe(0o600)
  expect(statSync(join(root, 'run')).mode & 0o777).toBe(0o700)
  expect(lines.join('\n') + readFileSync(backup, 'utf8')).not.toContain(TOKEN)

  calls = []
  expect(await run([target('A1', 'Pepper Quill')], true)).toMatchObject({ right: 1, changed: 0 })
  expect(calls).toEqual([['apps.manifest.export', 'A1']])

  expect(await run([restoreTarget(backup)], true, { dir: 'undo' })).toMatchObject({ changed: 1 })
  expect(apps.A1).toEqual(original)
})

it('spaces updates a minute apart and obeys a rate limit', async () => {
  apps.A2 = manifest('rune-voss')
  limitNext = 1
  expect(await run([target('A1', 'Pepper Quill'), target('A2', 'Rune Voss')], true)).toMatchObject({
    changed: 2
  })
  expect(waits).toEqual([7000, 61_000])
})

it('carries on past one bad app, and stops at a bad token', async () => {
  const targets = [
    target('GONE', 'Ada Vale'),
    target('A2', 'A name much longer than Slack allows'),
    target('A1', 'Pepper Quill')
  ]
  expect(await run(targets, true)).toMatchObject({ failed: 2, changed: 1 })
  calls = []
  await expect(run(targets, true, { token: 'xoxe.xoxp-wrong' })).rejects.toThrow('invalid_auth')
  expect(calls).toHaveLength(1)
})

it('takes only an access token', () => {
  expect(checkToken(TOKEN)).toBe(TOKEN)
  expect(() => checkToken('xoxe-1-refresh')).toThrow('refresh token')
  expect(() => checkToken('xoxb-bot')).toThrow('not a configuration access token')
})

it('finds each connected bot’s app and new name', () => {
  const app = (appId, teamId = 'T1') => ({ appId, teamId })
  const bots = [
    { name: 'Pepper Quill (Personal Assistant)', slack: app('A1') },
    { name: 'Rune Voss (Engineer)', slack: app('A2'), slackApps: [app('A2')] },
    { name: 'Ada Vale (Engineer)', slack: null }
  ]
  expect(slackBots(bots).map((bot) => [bot.name, bot.appId])).toEqual([
    ['Pepper Quill', 'A1'],
    ['Rune Voss', 'A2']
  ])
  expect(slackBots(bots, { only: ['pepper quill'] })).toHaveLength(1)
  expect(() => slackBots(bots, { only: ['Ada Vale'] })).toThrow('No bot with a Slack app')
  bots[1].slackApps = [app('A3', 'T2')]
  expect(() => slackBots(bots)).toThrow('--team')
  expect(slackBots(bots, { team: 'T2' }).map((bot) => bot.appId)).toEqual(['A3'])
})
