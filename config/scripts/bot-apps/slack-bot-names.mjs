#!/usr/bin/env node
// Sets each employee bot's Slack display name to "First Last (Title)" through Slack's App Manifest
// API, and leaves every app name as it is. Previews by default; --apply changes Slack. A person types the token at a hidden
// prompt; a runner passes tokens in the environment and gets a rotated one back through a file.
// Tokens stay in memory and the new refresh token; nothing prints one.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual, parseArgs, stripVTControlCharacters } from 'node:util'

const APP_NAME_MAX = 35
const DISPLAY_NAME_MAX = 80
// Slack takes about one apps.manifest.update a minute from a configuration token.
const UPDATE_GAP_MS = 61_000
const MAX_RATE_LIMIT_WAITS = 3
const RETRY_WAITS_MS = [5_000, 20_000]
// Slack failing on its side; the same call can work a moment later.
const PASSING_ERRORS = new Set([
  'fatal_error',
  'internal_error',
  'request_timeout',
  'service_unavailable'
])
const TOKEN_ERRORS = new Set([
  'account_inactive',
  'invalid_auth',
  'not_authed',
  'not_allowed_token_type',
  'token_expired',
  'token_revoked'
])

const USAGE = `Usage: node config/scripts/bot-apps/slack-bot-names.mjs [options]

Sets each employee bot's display name to "First Last (Title)", as the bot is named in Orca.
App names are never changed. A display name over 80 characters is flagged and left as it is,
never shortened. A bot not named "First Last (Title)" is left alone.

  (no options)        show old and new names; change nothing
  --only '<name>'     only this bot, by First Last or full name; repeat for more
  --confirm           show old and new names, then ask before changing them
  --apply             change the names in Slack without asking
  --restore <file>    put back the names saved in this file (preview unless --apply)
  --refresh-out <file> where to leave the new refresh token after a rotation
  --team <id>         the Slack workspace, when bots are in more than one
  --state <file>      Orca's profile-state.db, when it is not in the usual place

Environment, for running unattended (a runner injects these from Infisical):
  SLACK_BOT_NAMES_ACCESS_TOKEN   a current xoxe.xoxp- token; used as is, nothing is rotated
  SLACK_BOT_NAMES_REFRESH_TOKEN  an xoxe- token; rotated into an access token before work starts,
                                 and into a new one again if the token dies mid-run
  SLACK_BOT_NAMES_REFRESH_TOKEN_FILE  the file --refresh-out writes the new refresh token to; the
                                 runner saves it back to Infisical, because rotating spends the old
With a refresh token and nowhere to write the new one, the run refuses to start: it would burn
the key. With no environment token, one is typed at a hidden prompt. Failing apps leave ALERT
lines on stderr and exit 1.`

class SlackError extends Error {
  constructor(method, code, pointers = []) {
    super(`${method}: ${code}${pointers.length > 0 ? ` at ${pointers.join(', ')}` : ''}`)
    this.code = code
  }
}

export function checkToken(token) {
  if (/^xoxe\.xoxp-[\w-]+$/.test(token)) {
    return token
  }
  throw new Error(
    token.startsWith('xoxe-')
      ? 'That is the refresh token. Paste the access token, which starts with xoxe.xoxp-'
      : 'That is not a configuration access token. It starts with xoxe.xoxp-'
  )
}

export function checkRefresh(token) {
  if (/^xoxe-[\w-]+$/.test(token)) {
    return token
  }
  throw new Error(
    token.startsWith('xoxe.xoxp-')
      ? 'That is the access token. The environment needs the refresh token, which starts with xoxe-'
      : 'That is not a refresh token. It starts with xoxe-'
  )
}

/** What the environment hands over: the two tokens and where the rotated refresh token goes. */
export function envTokens(env = process.env, refreshOut) {
  const access = (env.SLACK_BOT_NAMES_ACCESS_TOKEN ?? '').trim()
  const refresh = (env.SLACK_BOT_NAMES_REFRESH_TOKEN ?? '').trim()
  const outFile = (refreshOut ?? env.SLACK_BOT_NAMES_REFRESH_TOKEN_FILE ?? '').trim()
  if (access) {
    checkToken(access)
  }
  // Checked before anything is rotated: a spent refresh token is gone for good.
  if (refresh && !outFile) {
    throw new Error(
      'Rotating spends the refresh token; pass --refresh-out or set SLACK_BOT_NAMES_REFRESH_TOKEN_FILE so the next run gets the new one'
    )
  }
  if (refresh) {
    checkRefresh(refresh)
  }
  return { access, refresh, outFile }
}

/** Trades a refresh token for a ~12-hour configuration access token. Slack sends a new refresh
 *  token with every rotation and spends the old one, so tooling.tokens.rotate takes form encoding
 *  and no Authorization header, unlike the other calls. */
export async function rotateToken(refresh, { fetch = globalThis.fetch } = {}) {
  checkRefresh(refresh)
  const response = await fetch('https://slack.com/api/tooling.tokens.rotate', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }),
    redirect: 'error',
    signal: AbortSignal.timeout(30_000)
  })
  const answer = await response.json().catch(() => null)
  if (!answer?.ok) {
    throw new SlackError('tooling.tokens.rotate', answer?.error ?? `HTTP ${response.status}`)
  }
  if (!answer.token || !answer.refresh_token) {
    throw new Error('tooling.tokens.rotate: Slack said yes but sent no tokens back')
  }
  return { token: answer.token, refresh: answer.refresh_token, team: answer.team_id }
}

/** Leaves the new refresh token where the runner can read it: private, and whole or absent. */
export function saveRefresh(file, token) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const next = `${file}.next`
  writeFileSync(next, `${token}\n`, { mode: 0o600 })
  renameSync(next, file)
}

/** The access token for this run, without asking a person if the environment has the keys.
 *  `renew` rotates again (used when the token dies mid-run) or is null for a fixed token. */
export async function acquireToken({
  env = process.env,
  refreshOut,
  ask,
  rotate = rotateToken,
  save = saveRefresh,
  log = () => {}
}) {
  const { access, refresh, outFile } = envTokens(env, refreshOut)
  if (access) {
    return { token: access, renew: null }
  }
  if (!refresh) {
    return { token: checkToken(await ask()), renew: null }
  }
  let current = refresh
  const renew = async () => {
    const fresh = await rotate(current)
    current = fresh.refresh
    // Saved before the access token is spent on any change, so a crash cannot strand the new key.
    save(outFile, fresh.refresh)
    log('Rotated a fresh Slack access token.')
    return fresh.token
  }
  return { token: await renew(), renew, outFile }
}

/** When a dead token left apps unhandled, rotate once and run those apps again; the rest stand. */
export async function renewAndRetry({ outcomes, renew, run, log = () => {} }) {
  const stuck = outcomes.filter(
    ({ outcome, code }) =>
      outcome === 'not reached' || (outcome === 'failed' && TOKEN_ERRORS.has(code))
  )
  if (stuck.length === 0 || !renew) {
    return outcomes
  }
  let token
  try {
    token = await renew()
  } catch (error) {
    log(`Could not rotate again: ${shown(error.message)}`)
    return outcomes
  }
  const again = await run(
    token,
    stuck.map(({ target }) => target)
  )
  return [...outcomes.filter((entry) => !stuck.includes(entry)), ...again]
}

/** One stderr line per app that needs attention, code included (app_not_found, invalid_manifest…). */
export function alertLines(outcomes) {
  return outcomes
    .filter(({ outcome }) => ['failed', 'not reached', 'too long'].includes(outcome))
    .map(({ target, reason }) => `ALERT: ${target.label}: ${reason}`)
}

const EMPLOYEE = /^(\S+(?:\s+\S+)+)\s*\(\s*([^()]*?)\s*\)$/
const tidy = (text) => text.replace(/\s+/g, ' ')

/** "First Last" and "First Last (Title)" of a bot named that way in Orca, spacing tidied; null
 *  for any other name (a service app, or a person with no title). */
export function employeeNames(name) {
  const match = EMPLOYEE.exec(String(name ?? '').trim())
  if (!match?.[2]) {
    return null
  }
  const person = tidy(match[1])
  return { person, display: `${person} (${tidy(match[2])})` }
}

/** Every bot with a Slack app, its "First Last", the display name it should have (null when it is
 *  not an employee bot), and its app's id. */
export function slackBots(bots, { team, only = [] } = {}) {
  const connected = bots.flatMap((bot) => {
    const names = employeeNames(bot.name)
    return (bot.slackApps ?? (bot.slack ? [bot.slack] : [])).map((app) => ({
      fullName: bot.name,
      name: names?.person ?? bot.name,
      display: names?.display ?? null,
      appId: app.appId,
      teamId: app.teamId
    }))
  })
  const teams = [...new Set(connected.map((bot) => bot.teamId))]
  if (!team && teams.length > 1) {
    throw new Error(
      `Bots are in more than one workspace; pass --team with one of ${teams.join(', ')}`
    )
  }
  const inTeam = connected.filter((bot) => !team || bot.teamId === team)
  const same = (a, b) => a.toLowerCase() === b.trim().toLowerCase()
  const matches = (bot, wanted) => same(bot.name, wanted) || same(bot.fullName, wanted)
  for (const wanted of only) {
    if (!inTeam.some((bot) => matches(bot, wanted))) {
      throw new Error(`No bot with a Slack app is named "${wanted}"`)
    }
  }
  return only.length > 0
    ? inTeam.filter((bot) => only.some((wanted) => matches(bot, wanted)))
    : inTeam
}

/** Splits the bots into the apps to check and the ones settled without asking Slack: a display
 *  name over Slack's limit is flagged whole, never shortened, and a non-employee bot is left alone. */
export function planNames(found) {
  const targets = []
  const settled = []
  for (const bot of found) {
    const target = { appId: bot.appId, label: bot.name, names: { display: bot.display } }
    if (!bot.display) {
      settled.push({
        target,
        outcome: 'left alone',
        reason: 'not named "First Last (Title)" in Orca'
      })
    } else if (bot.display.length > DISPLAY_NAME_MAX) {
      settled.push({
        target,
        outcome: 'too long',
        reason: `"${bot.display}" is ${bot.display.length} characters and Slack allows ${DISPLAY_NAME_MAX}; not shortened, not changed`
      })
    } else {
      targets.push(target)
    }
  }
  return { targets, settled }
}

export function readBots(statePath) {
  const db = new DatabaseSync(statePath, { readOnly: true })
  try {
    const row = db
      .prepare("SELECT payload FROM profile_state_documents WHERE domain = 'bots'")
      .get()
    const bots = row && JSON.parse(row.payload)
    if (!Array.isArray(bots)) {
      throw new Error(`No bots found in ${statePath}`)
    }
    return bots
  } finally {
    db.close()
  }
}

/** Calls Slack, trying again when the network or Slack itself fails for a moment. */
export function slackClient(token, { fetch = globalThis.fetch, wait = sleep, log } = {}) {
  const once = slackCaller(token, { fetch, wait, log })
  return async (method, body) => {
    for (let tries = 0; ; tries++) {
      try {
        return await once(method, body)
      } catch (error) {
        const passing =
          !(error instanceof SlackError) ||
          PASSING_ERRORS.has(error.code) ||
          error.code.startsWith('HTTP 5')
        if (!passing || tries >= RETRY_WAITS_MS.length) {
          throw error
        }
        log?.(`  ${shown(error.message)}; trying again.`)
        await wait(RETRY_WAITS_MS[tries])
      }
    }
  }
}

function slackCaller(token, { fetch, wait, log }) {
  return async (method, body) => {
    for (let waits = 0; ; waits++) {
      const response = await fetch(`https://slack.com/api/${method}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=utf-8'
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(30_000)
      })
      const answer = await response.json().catch(() => null)
      if (response.status === 429 || answer?.error === 'ratelimited') {
        if (waits >= MAX_RATE_LIMIT_WAITS) {
          throw new SlackError(method, 'ratelimited')
        }
        const seconds = Math.min(Number(response.headers.get('retry-after')) || 60, 300)
        log?.(`  Slack asked for a pause of ${seconds} seconds.`)
        await wait(seconds * 1000)
        continue
      }
      if (!answer?.ok) {
        // Only the code and pointers: Slack's messages can quote the manifest.
        const pointers = (answer?.errors ?? []).map((entry) => entry.pointer).filter(Boolean)
        throw new SlackError(method, answer?.error ?? `HTTP ${response.status}`, pointers)
      }
      return answer
    }
  }
}

const namesOf = (manifest) => ({
  app: manifest.display_information?.name,
  display: manifest.features?.bot_user?.display_name
})

/** The manifest with this display name. The app name changes only when one is given, which only
 *  --restore does. */
export function withNames(manifest, { app, display }) {
  if (!manifest.display_information || !manifest.features?.bot_user) {
    throw new Error('its manifest has no app name or no bot user')
  }
  if (app !== undefined && (!app || app.length > APP_NAME_MAX)) {
    throw new Error(
      `"${app}" is not 1 to ${APP_NAME_MAX} characters, Slack's limit for an app name`
    )
  }
  if (!display || display.length > DISPLAY_NAME_MAX) {
    throw new Error(`"${display}" is not 1 to ${DISPLAY_NAME_MAX} characters`)
  }
  const next = structuredClone(manifest)
  if (app !== undefined) {
    next.display_information.name = app
  }
  next.features.bot_user.display_name = display
  return next
}

// Slack text goes to a terminal: drop anything that could move the cursor.
const shown = (text) => stripVTControlCharacters(String(text ?? '(none)')).replace(/\p{Cc}/gu, '')
const describe = ({ app, display }) =>
  app === undefined
    ? `display "${shown(display)}"`
    : `app "${shown(app)}", display "${shown(display)}"`

/** Previews, or with `apply` makes, each target's name change. Returns every target's outcome: one bad
 *  app never stops the rest, and a rejected token leaves the rest marked as not reached. */
export async function changeNames({ targets, call, apply, backupDir, log, wait = sleep }) {
  const outcomes = []
  const end = (target, outcome, reason, code) => outcomes.push({ target, outcome, reason, code })
  let updatedBefore = false
  let rejected
  for (const target of targets) {
    if (rejected) {
      end(target, 'not reached', rejected)
      continue
    }
    try {
      const { manifest } = await call('apps.manifest.export', { app_id: target.appId })
      const old = namesOf(manifest)
      const next = withNames(manifest, target.names)
      if (isDeepStrictEqual(next, manifest)) {
        end(target, 'already right')
        log(`${target.label}: already right`)
        continue
      }
      const keepsApp = target.names.app === undefined
      log(
        `${target.label}: ${describe(keepsApp ? { display: old.display } : old)} -> ${describe(target.names)}${keepsApp ? `; app name "${shown(old.app)}" kept` : ''}`
      )
      if (!apply) {
        end(target, 'would change')
        continue
      }
      if (updatedBefore) {
        log('  Waiting a minute for Slack’s limit.')
        await wait(UPDATE_GAP_MS)
      }
      mkdirSync(backupDir, { recursive: true, mode: 0o700 })
      const backup = join(backupDir, `${target.appId}.json`)
      const saved = { appId: target.appId, label: target.label, manifest }
      writeFileSync(backup, `${JSON.stringify(saved, null, 2)}\n`, { mode: 0o600, flag: 'wx' })
      log(`  Saved the original: ${backup}`)
      updatedBefore = true
      const answer = await call('apps.manifest.update', {
        app_id: target.appId,
        manifest: JSON.stringify(next)
      })
      const after = await call('apps.manifest.export', { app_id: target.appId })
      if (!isDeepStrictEqual(after.manifest, next)) {
        throw new Error('Slack accepted the change, but its manifest is not exactly what was sent')
      }
      end(target, 'changed')
      log(
        `  Changed and checked.${answer.permissions_updated ? ' Slack says to reinstall it.' : ''}`
      )
    } catch (error) {
      end(target, 'failed', shown(error.message), error.code)
      log(`${target.label}: FAILED, ${shown(error.message)}`)
      if (TOKEN_ERRORS.has(error.code)) {
        rejected = `Slack stopped accepting the token (${error.code})`
      }
    }
  }
  return outcomes
}

/** Names every bot under its outcome, so none can be missed without being listed. */
export function report(outcomes, unconnected = []) {
  const groups = Map.groupBy(outcomes, ({ outcome }) => outcome)
  const lines = [...groups].flatMap(([outcome, entries]) => [
    `${outcome} (${entries.length}):`,
    ...entries.map(({ target, reason }) => `  ${target.label}${reason ? `: ${reason}` : ''}`)
  ])
  if (unconnected.length > 0) {
    lines.push(`no Slack app in Orca, so not checked (${unconnected.length}):`)
    lines.push(...unconnected.map((name) => `  ${name}`))
  }
  return lines.join('\n')
}

export function restoreTarget(file) {
  const { appId, label, manifest } = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof appId !== 'string' || !manifest) {
    throw new Error(`${file} is not a manifest saved by this script`)
  }
  return { appId, label, names: namesOf(manifest) }
}

function askHidden(question) {
  const { stdin, stderr } = process
  if (!stdin.isTTY) {
    throw new Error('Run this in a terminal: the token is typed at a prompt, never piped or passed')
  }
  return new Promise((resolve, reject) => {
    let typed = ''
    const finish = (settle) => {
      stdin.off('data', onData)
      stdin.setRawMode(false)
      stdin.pause()
      stderr.write('\n')
      settle()
    }
    const onData = (chunk) => {
      // Bracketed paste wraps the pasted text in escape sequences.
      for (const key of chunk.replaceAll('\u001b[200~', '').replaceAll('\u001b[201~', '')) {
        if (key === '\r' || key === '\n') {
          return finish(() => resolve(typed.trim()))
        }
        if (key === '\x03' || key === '\x04') {
          return finish(() => reject(new Error('Cancelled')))
        }
        typed = key === '\x7f' || key === '\b' ? typed.slice(0, -1) : typed + key
      }
    }
    // Raw mode first, so nothing typed after the prompt appears can be echoed.
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.on('data', onData)
    stdin.resume()
    stderr.write(question)
  })
}

async function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      confirm: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
      'refresh-out': { type: 'string' },
      only: { type: 'string', multiple: true, default: [] },
      restore: { type: 'string' },
      state: { type: 'string' },
      team: { type: 'string' }
    }
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  const state =
    values.state ?? join(homedir(), '.config/orca/profiles/local-default/profile-state.db')
  const bots = values.restore ? [] : readBots(state)
  const { targets, settled } = values.restore
    ? { targets: [restoreTarget(values.restore)], settled: [] }
    : planNames(slackBots(bots, values))
  const unconnected =
    values.only.length > 0
      ? []
      : bots.filter((bot) => !(bot.slackApps?.length || bot.slack)).map((bot) => bot.name)
  console.log(`${targets.length} Slack app${targets.length === 1 ? '' : 's'} to check.`)
  // Before the token is asked for: these need no answer from Slack.
  for (const { target, outcome, reason } of settled) {
    console.log(
      `${target.label}: ${outcome === 'too long' ? 'TOO LONG, ' : 'left alone, '}${reason}`
    )
  }
  let { token, renew } = await acquireToken({
    refreshOut: values['refresh-out'],
    ask: () => askHidden('Slack configuration access token (hidden): ')
  })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const folder = join(homedir(), '.local/state/epsilonkit')
  const change = (chosen, apply) =>
    changeNames({
      targets: chosen,
      // Reads `token` at call time, so a mid-run rotation applies to the retry.
      call: slackClient(token, { log: console.log }),
      apply,
      backupDir: join(folder, 'slack-manifests', stamp),
      log: console.log
    })
  let outcomes = await change(targets, values.apply)
  outcomes = await renewAndRetry({
    outcomes,
    renew,
    run: async (fresh, chosen) => {
      token = fresh
      return change(chosen, values.apply)
    },
    log: console.log
  })
  const waiting = outcomes.filter(({ outcome }) => outcome === 'would change')
  if (values.confirm && !values.apply && waiting.length > 0) {
    const minutes = waiting.length
    const answer = await ask(
      `\nChange these ${waiting.length} apps now? It takes about ${minutes} minute${minutes === 1 ? '' : 's'}. Type yes: `
    )
    if (answer.trim().toLowerCase() === 'yes') {
      const changed = await change(
        waiting.map(({ target }) => target),
        true
      )
      outcomes = [...outcomes.filter(({ outcome }) => outcome !== 'would change'), ...changed]
    }
  }
  outcomes = [...outcomes, ...settled]
  const text = report(outcomes, unconnected)
  const reports = join(folder, 'slack-name-reports')
  mkdirSync(reports, { recursive: true, mode: 0o700 })
  const file = join(reports, `${stamp}.txt`)
  writeFileSync(file, `${text}\n`, { mode: 0o600, flag: 'wx' })
  console.log(`\n${text}\n\nSaved this report: ${file}`)
  const alerts = alertLines(outcomes)
  if (alerts.length > 0) {
    console.error(alerts.join('\n'))
  }
  process.exitCode = outcomes.some(({ outcome }) => /failed|not reached|too long/.test(outcome))
    ? 1
    : 0
}

async function ask(question) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return await prompt.question(question)
  } finally {
    prompt.close()
  }
}

if (process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.error(shown(error.message))
    process.exitCode = 1
  })
}
