import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  acquireToken,
  alertLines,
  changeNames,
  employeeNames,
  checkRefresh,
  checkToken,
  envTokens,
  planNames,
  renewAndRetry,
  report,
  restoreTarget,
  rotateToken,
  saveRefresh,
  slackBots,
  slackClient
} from './slack-bot-names.mjs'

const TOKEN = 'xoxe.xoxp-1-mock-token'
const REFRESH = 'xoxe-1-mock-refresh'
let root
let lines
let waits
let apps
let calls
let limitNext
let dropNext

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
  if (dropNext > 0) {
    dropNext--
    throw new TypeError('fetch failed')
  }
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

const target = (appId, name) => ({ appId, label: name, names: { display: name } })
const log = (line) => lines.push(line)
const wait = async (ms) => void waits.push(ms)
const count = (outcomes) =>
  Object.fromEntries(
    [...Map.groupBy(outcomes, ({ outcome }) => outcome)].map(([key, list]) => [key, list.length])
  )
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
  dropNext = 0
  apps = { A1: manifest('pepper-quill-personal-assistant'), A2: manifest('Rune Voss') }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('previews without changing or saving anything', async () => {
  const before = structuredClone(apps)
  const counts = await run([target('A1', 'Pepper Quill'), target('A2', 'Rune Voss')], false)
  expect(count(counts)).toEqual({ 'already right': 1, 'would change': 1 })
  expect(apps).toEqual(before)
  expect(calls.every(([method]) => method === 'apps.manifest.export')).toBe(true)
  expect(readdirSync(root)).toEqual([])
  expect(lines[0]).toContain('"pepper-quill-personal-assistant"')
  expect(lines[0]).toContain('"Pepper Quill"')
})

it('changes only the display name, after saving the original privately', async () => {
  const original = structuredClone(apps.A1)
  expect(count(await run([target('A1', 'Pepper Quill')], true))).toEqual({ changed: 1 })
  const expected = structuredClone(original)
  expected.features.bot_user.display_name = 'Pepper Quill'
  expect(lines[0]).toContain('app name "pepper-quill-personal-assistant" kept')
  expect(apps.A1).toEqual(expected)
  const backup = join(root, 'run', 'A1.json')
  expect(JSON.parse(readFileSync(backup, 'utf8')).manifest).toEqual(original)
  expect(statSync(backup).mode & 0o777).toBe(0o600)
  expect(statSync(join(root, 'run')).mode & 0o777).toBe(0o700)
  expect(lines.join('\n') + readFileSync(backup, 'utf8')).not.toContain(TOKEN)

  calls = []
  expect(count(await run([target('A1', 'Pepper Quill')], true))).toEqual({ 'already right': 1 })
  expect(calls).toEqual([['apps.manifest.export', 'A1']])

  expect(count(await run([restoreTarget(backup)], true, { dir: 'undo' }))).toEqual({ changed: 1 })
  expect(apps.A1).toEqual(original)
})

it('spaces updates a minute apart and obeys a rate limit', async () => {
  apps.A2 = manifest('rune-voss')
  limitNext = 1
  const both = [target('A1', 'Pepper Quill'), target('A2', 'Rune Voss')]
  expect(count(await run(both, true))).toEqual({ changed: 2 })
  expect(waits).toEqual([7000, 61_000])
})

it('carries on past one bad app, and lists every bot a rejected token left out', async () => {
  const tooLong = `A name much longer than Slack allows ${'x'.repeat(50)}`
  const targets = [target('GONE', 'Ada Vale'), target('A2', tooLong), target('A1', 'Pepper Quill')]
  expect(count(await run(targets, true))).toEqual({ failed: 2, changed: 1 })
  calls = []
  const stopped = await run(targets, true, { token: 'xoxe.xoxp-wrong' })
  expect(calls).toHaveLength(1)
  expect(report(stopped, ['Elo Epsilon'])).toBe(
    [
      'failed (1):',
      '  Ada Vale: apps.manifest.export: invalid_auth',
      'not reached (2):',
      `  ${tooLong}: Slack stopped accepting the token (invalid_auth)`,
      '  Pepper Quill: Slack stopped accepting the token (invalid_auth)',
      'no Slack app in Orca, so not checked (1):',
      '  Elo Epsilon'
    ].join('\n')
  )
})

it('tries again after a dropped connection, then gives up on that app only', async () => {
  dropNext = 2
  expect(count(await run([target('A1', 'Pepper Quill')], true))).toEqual({ changed: 1 })
  dropNext = 3
  const both = [target('A2', 'Rune Voss'), target('A1', 'Pepper Quill')]
  expect(count(await run(both, true, { dir: 'again' }))).toEqual({ failed: 1, 'already right': 1 })
})

it('takes only an access token', () => {
  expect(checkToken(TOKEN)).toBe(TOKEN)
  expect(() => checkToken('xoxe-1-refresh')).toThrow('refresh token')
  expect(() => checkToken('xoxb-bot')).toThrow('not a configuration access token')
})

it('takes only a refresh token', () => {
  expect(checkRefresh(REFRESH)).toBe(REFRESH)
  expect(() => checkRefresh(TOKEN)).toThrow('access token')
  expect(() => checkRefresh('xoxb-bot')).toThrow('not a refresh token')
})

it('rotates a form-encoded request with no auth header, and keeps both new tokens', async () => {
  let request
  const fetch = async (url, init) => {
    request = { url, ...init }
    return new Response(
      JSON.stringify({ ok: true, token: TOKEN, refresh_token: 'xoxe-1-next', team_id: 'T9' })
    )
  }
  expect(await rotateToken(REFRESH, { fetch })).toEqual({
    token: TOKEN,
    refresh: 'xoxe-1-next',
    team: 'T9'
  })
  expect(request.url).toBe('https://slack.com/api/tooling.tokens.rotate')
  expect(request.headers).toBeUndefined()
  expect(String(request.body)).toBe(`grant_type=refresh_token&refresh_token=${REFRESH}`)

  const refused = async () =>
    new Response(JSON.stringify({ ok: false, error: 'invalid_refresh_token' }))
  await expect(rotateToken(REFRESH, { fetch: refused })).rejects.toThrow(
    'tooling.tokens.rotate: invalid_refresh_token'
  )
  await expect(rotateToken('xoxb-bot', { fetch })).rejects.toThrow('not a refresh token')
})

it('refuses to rotate when the new key would have nowhere to go, without spending the old one', () => {
  expect(() => envTokens({ SLACK_BOT_NAMES_REFRESH_TOKEN: REFRESH })).toThrow(
    'SLACK_BOT_NAMES_REFRESH_TOKEN_FILE'
  )
  expect(envTokens({}, 'keep/here')).toEqual({ access: '', refresh: '', outFile: 'keep/here' })
})

it('works unattended: env access first, then rotation with the new key saved before use', async () => {
  const out = join(root, 'runner', 'refresh.token')
  const seen = []
  let next = 0
  const rotate = async (current) => {
    seen.push(current)
    return { token: `xoxe.xoxp-1-fresh-${next++}`, refresh: `xoxe-1-after-${next}` }
  }
  const asked = () => {
    throw new Error('prompted a person who is not there')
  }
  const fixed = await acquireToken({
    env: { SLACK_BOT_NAMES_ACCESS_TOKEN: TOKEN },
    ask: asked,
    rotate,
    save: () => {
      throw new Error('saved')
    }
  })
  expect(fixed).toEqual({ token: TOKEN, renew: null })

  const log = []
  const rotated = await acquireToken({
    env: { SLACK_BOT_NAMES_REFRESH_TOKEN: REFRESH, SLACK_BOT_NAMES_REFRESH_TOKEN_FILE: out },
    ask: asked,
    rotate,
    save: saveRefresh,
    log: (line) => log.push(line)
  })
  expect(rotated.token).toBe('xoxe.xoxp-1-fresh-0')
  // The spent key is already replaced where the runner reads it, before any change is attempted.
  expect(readFileSync(out, 'utf8')).toBe('xoxe-1-after-1\n')
  expect(statSync(out).mode & 0o777).toBe(0o600)
  expect(await rotated.renew()).toBe('xoxe.xoxp-1-fresh-1')
  expect(seen).toEqual([REFRESH, 'xoxe-1-after-1'])
  expect(readFileSync(out, 'utf8')).toBe('xoxe-1-after-2\n')
  expect(log.join('\n')).not.toContain('xoxe')

  const typed = await acquireToken({ env: {}, ask: async () => TOKEN, rotate, save: saveRefresh })
  expect(typed).toEqual({ token: TOKEN, renew: null })
})

it('writes the whole new key or none of it', () => {
  const out = join(root, 'deep', 'refresh.token')
  saveRefresh(out, REFRESH)
  expect(readFileSync(out, 'utf8')).toBe(`${REFRESH}\n`)
  expect(readdirSync(join(root, 'deep'))).toEqual(['refresh.token'])
  expect(statSync(out).mode & 0o777).toBe(0o600)
})

it('rotates once when the token dies mid-run, then finishes only the apps it lost', async () => {
  const targets = [target('A1', 'Pepper Quill'), target('A2', 'Rune Voss')]
  const dead = async () => {
    throw Object.assign(new Error('apps.manifest.export: token_expired'), {
      code: 'token_expired'
    })
  }
  const lost = await changeNames({
    targets,
    apply: true,
    call: dead,
    backupDir: join(root, 'lost'),
    log,
    wait
  })
  expect(lost.map(({ outcome }) => outcome)).toEqual(['failed', 'not reached'])

  let retried
  const done = await renewAndRetry({
    outcomes: lost,
    renew: async () => 'xoxe.xoxp-1-rotated',
    run: async (token, chosen) => {
      retried = { token, labels: chosen.map((one) => one.label) }
      return chosen.map((one) => ({ target: one, outcome: 'already right' }))
    }
  })
  expect(retried).toEqual({
    token: 'xoxe.xoxp-1-rotated',
    labels: ['Pepper Quill', 'Rune Voss']
  })
  expect(done.map(({ outcome }) => outcome)).toEqual(['already right', 'already right'])

  let passes = 0
  const still = await renewAndRetry({
    outcomes: done,
    renew: async () => {
      passes++
      return 'unused'
    },
    run: async () => {
      throw new Error('ran again')
    }
  })
  expect([passes, still]).toEqual([0, done])

  const broke = await renewAndRetry({
    outcomes: lost,
    renew: async () => {
      throw Object.assign(new Error('tooling.tokens.rotate: invalid_refresh_token'), {
        code: 'invalid_refresh_token'
      })
    },
    run: async () => {
      throw new Error('ran after a failed rotation')
    },
    log
  })
  expect(broke.map(({ outcome }) => outcome)).toEqual(['failed', 'not reached'])
  expect(lines.join('\n')).toContain('invalid_refresh_token')
  expect(lines.join('\n')).not.toContain('xoxe.xoxp')
})

it('alerts on every app that did not end well, with Slack’s code', async () => {
  const gone = await run([target('GONE', 'Ada Vale')], true)
  expect(alertLines(gone)).toEqual(['ALERT: Ada Vale: apps.manifest.export: app_not_found'])
  expect(alertLines(await run([target('A1', 'Pepper Quill')], true))).toEqual([])
})

it('finds each connected bot’s app, person and display name', () => {
  const app = (appId, teamId = 'T1') => ({ appId, teamId })
  const bots = [
    { name: 'Pepper Quill (Chief of Staff)', slack: app('A1') },
    { name: 'Rune Voss (Engineer)', slack: app('A2'), slackApps: [app('A2')] },
    { name: 'Ada Vale (Engineer)', slack: null },
    { name: 'epsilonkit-dogfood', slack: app('A4') }
  ]
  expect(slackBots(bots).map((bot) => [bot.name, bot.display, bot.appId])).toEqual([
    ['Pepper Quill', 'Pepper Quill (Chief of Staff)', 'A1'],
    ['Rune Voss', 'Rune Voss (Engineer)', 'A2'],
    ['epsilonkit-dogfood', null, 'A4']
  ])
  expect(slackBots(bots, { only: ['pepper quill'] })).toHaveLength(1)
  expect(slackBots(bots, { only: ['Pepper Quill (Chief of Staff)'] })).toHaveLength(1)
  expect(() => slackBots(bots, { only: ['Ada Vale'] })).toThrow('No bot with a Slack app')
  bots[1].slackApps = [app('A3', 'T2')]
  expect(() => slackBots(bots)).toThrow('--team')
  expect(slackBots(bots, { team: 'T2' }).map((bot) => bot.appId)).toEqual(['A3'])
})

it('reads First Last (Title) from the Orca name, and nothing else as an employee', () => {
  expect(employeeNames('Pepper Quill (Chief of Staff)')).toEqual({
    person: 'Pepper Quill',
    display: 'Pepper Quill (Chief of Staff)'
  })
  expect(employeeNames('  Tycho  Brandt(CTO &  COO) ').display).toBe('Tycho Brandt (CTO & COO)')
  expect(employeeNames('Fenwick Vance (General Manager, Music)').display).toBe(
    'Fenwick Vance (General Manager, Music)'
  )
  for (const other of ['epsilonkit-dogfood', 'Pepper Quill', 'Pepper Quill ()', 'Bot (Title)']) {
    expect(employeeNames(other)).toBeNull()
  }
})

it('sets First Last (Title) as the display name, keeps the app name, and a rerun changes nothing', async () => {
  apps.A1 = manifest('Pepper Quill')
  const { targets } = planNames(
    slackBots([{ name: 'Pepper Quill (Chief of Staff)', slack: { appId: 'A1', teamId: 'T1' } }])
  )
  expect(count(await run(targets, false))).toEqual({ 'would change': 1 })
  expect(apps.A1).toEqual(manifest('Pepper Quill'))
  expect(count(await run(targets, true))).toEqual({ changed: 1 })
  expect(apps.A1.display_information.name).toBe('Pepper Quill')
  expect(apps.A1.features.bot_user.display_name).toBe('Pepper Quill (Chief of Staff)')
  calls = []
  expect(count(await run(targets, true, { dir: 'again' }))).toEqual({ 'already right': 1 })
  expect(calls).toEqual([['apps.manifest.export', 'A1']])
})

it('flags a display name over 80 characters whole, and leaves a non-employee app alone', () => {
  const long = `Ada Vale (${'Very '.repeat(15)}Long Title)`
  const app = (appId) => ({ appId, teamId: 'T1' })
  const { targets, settled } = planNames(
    slackBots([
      { name: long, slack: app('A1') },
      { name: 'epsilonkit-dogfood', slack: app('A2') },
      { name: `Rune Voss (${'x'.repeat(68)})`, slack: app('A3') }
    ])
  )
  expect(targets.map(({ appId, names }) => [appId, names.display.length])).toEqual([['A3', 80]])
  expect(settled.map(({ outcome }) => outcome)).toEqual(['too long', 'left alone'])
  expect(settled[0].reason).toContain(`"${long}" is ${long.length} characters`)
  expect(alertLines(settled)).toHaveLength(1)
  expect(report(settled)).toContain('too long (1):')
})
