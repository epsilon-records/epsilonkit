#!/usr/bin/env node
// Sets each connected bot's Slack app name and display name to "First Last" through Slack's App
// Manifest API. Previews by default; --apply changes Slack. The token is typed at a hidden prompt and
// stays in memory.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { isDeepStrictEqual, parseArgs, stripVTControlCharacters } from 'node:util'
import { botPersonNames } from '../../../src/shared/bots/bot-person-name.ts'

const APP_NAME_MAX = 35
const DISPLAY_NAME_MAX = 80
// Slack takes about one apps.manifest.update a minute from a configuration token.
const UPDATE_GAP_MS = 61_000
const MAX_RATE_LIMIT_WAITS = 3
export const TOKEN_ERRORS = new Set([
  'account_inactive',
  'invalid_auth',
  'not_authed',
  'not_allowed_token_type',
  'token_expired',
  'token_revoked'
])

const USAGE = `Usage: node config/scripts/bot-apps/slack-bot-names.mjs [options]

  (no options)        show old and new names; change nothing
  --only '<name>'     only this bot, by First Last or full name; repeat for more
  --apply             change the names in Slack
  --restore <file>    put back the names saved in this file (preview unless --apply)
  --team <id>         the Slack workspace, when bots are in more than one
  --state <file>      Orca's profile-state.db, when it is not in the usual place`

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

/** Every bot with a Slack app, its new name, and its app's id. */
export function slackBots(bots, { team, only = [] } = {}) {
  const people = botPersonNames(bots.map((bot) => bot.name))
  const connected = bots.flatMap((bot, index) =>
    (bot.slackApps ?? (bot.slack ? [bot.slack] : [])).map((app) => ({
      fullName: bot.name,
      name: people[index],
      appId: app.appId,
      teamId: app.teamId
    }))
  )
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

/** `form` is for the token methods, which take no JSON and need no bearer token. */
export function slackClient(token, { fetch = globalThis.fetch, wait = sleep, log, form } = {}) {
  return async (method, body) => {
    for (let waits = 0; ; waits++) {
      const response = await fetch(`https://slack.com/api/${method}`, {
        method: 'POST',
        headers: form
          ? { 'Content-Type': 'application/x-www-form-urlencoded' }
          : {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json; charset=utf-8'
            },
        body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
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

export function withNames(manifest, { app, display }) {
  if (!manifest.display_information || !manifest.features?.bot_user) {
    throw new Error('its manifest has no app name or no bot user')
  }
  if (!app || app.length > APP_NAME_MAX) {
    throw new Error(
      `"${app}" is not 1 to ${APP_NAME_MAX} characters, Slack's limit for an app name`
    )
  }
  if (!display || display.length > DISPLAY_NAME_MAX) {
    throw new Error(`"${display}" is not 1 to ${DISPLAY_NAME_MAX} characters`)
  }
  const next = structuredClone(manifest)
  next.display_information.name = app
  next.features.bot_user.display_name = display
  return next
}

// Slack text goes to a terminal: drop anything that could move the cursor.
const shown = (text) => stripVTControlCharacters(String(text ?? '(none)')).replace(/\p{Cc}/gu, '')
const describe = ({ app, display }) => `app "${shown(app)}", display "${shown(display)}"`

/** Previews, or with `apply` makes, each target's name change. Returns counts, and tells `onResult`
 *  each app that ended right or failed; one bad app never stops the rest, a bad token does. */
export async function changeNames({
  targets,
  call,
  apply,
  backupDir,
  log,
  onResult,
  wait = sleep
}) {
  const counts = { right: 0, changed: 0, wouldChange: 0, failed: 0 }
  let updatedBefore = false
  for (const target of targets) {
    try {
      const { manifest } = await call('apps.manifest.export', { app_id: target.appId })
      const old = namesOf(manifest)
      const next = withNames(manifest, target.names)
      if (isDeepStrictEqual(next, manifest)) {
        counts.right++
        log(`${target.label}: already right`)
        onResult?.(target, true)
        continue
      }
      log(`${target.label}: ${describe(old)} -> ${describe(target.names)}`)
      if (!apply) {
        counts.wouldChange++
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
      counts.changed++
      onResult?.(target, true)
      log(
        `  Changed and checked.${answer.permissions_updated ? ' Slack says to reinstall it.' : ''}`
      )
    } catch (error) {
      if (TOKEN_ERRORS.has(error.code)) {
        throw error
      }
      counts.failed++
      onResult?.(target, false)
      log(`${target.label}: FAILED, ${shown(error.message)}`)
    }
  }
  return counts
}

export const botTarget = (bot) => ({
  appId: bot.appId,
  label: bot.name,
  names: { app: bot.name, display: bot.name }
})

export const defaultStatePath = () =>
  join(homedir(), '.config/orca/profiles/local-default/profile-state.db')

export function restoreTarget(file) {
  const { appId, label, manifest } = JSON.parse(readFileSync(file, 'utf8'))
  if (typeof appId !== 'string' || !manifest) {
    throw new Error(`${file} is not a manifest saved by this script`)
  }
  return { appId, label, names: namesOf(manifest) }
}

export function askHidden(question) {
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
      help: { type: 'boolean', default: false },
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
  const state = values.state ?? defaultStatePath()
  const targets = values.restore
    ? [restoreTarget(values.restore)]
    : slackBots(readBots(state), values).map(botTarget)
  console.log(`${targets.length} Slack app${targets.length === 1 ? '' : 's'} to check.`)
  const token = checkToken(await askHidden('Slack configuration access token (hidden): '))
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const counts = await changeNames({
    targets,
    call: slackClient(token, { log: console.log }),
    apply: values.apply,
    backupDir: join(homedir(), '.local/state/epsilonkit/slack-manifests', stamp),
    log: console.log
  })
  console.log(
    values.apply
      ? `Changed ${counts.changed}, already right ${counts.right}, failed ${counts.failed}.`
      : `Preview only, nothing changed. Would change ${counts.wouldChange}, already right ${counts.right}, failed ${counts.failed}. Add --apply to change them.`
  )
  process.exitCode = counts.failed > 0 ? 1 : 0
}

if (process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.error(shown(error.message))
    process.exitCode = 1
  })
}
