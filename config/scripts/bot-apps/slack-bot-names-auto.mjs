#!/usr/bin/env node
// Gives newly connected bots their "First Last" Slack name without anyone typing a token. A systemd user
// timer runs `run`, which contacts Slack only when Orca's own bot list has an app it has not finished.
// The stored key is a Slack refresh token: it reaches every app its owner has in that workspace.
import { execFileSync } from 'node:child_process'
import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseArgs } from 'node:util'
import {
  askHidden,
  botTarget,
  changeNames,
  defaultStatePath,
  readBots,
  slackBots,
  slackClient,
  TOKEN_ERRORS
} from './slack-bot-names.mjs'

const UNIT = 'epsilonkit-slack-names'
const RETRY_FAILED_APP_MS = 24 * 60 * 60 * 1000
const REPO = join(import.meta.dirname, '../../..')
// Everything the timer runs. It gets its own copy, so a removed workspace cannot stop it and an
// edited one cannot change what handles the key.
const INSTALLED = [
  'config/scripts/bot-apps/slack-bot-names-auto.mjs',
  'config/scripts/bot-apps/slack-bot-names.mjs',
  'src/shared/bots/bot-person-name.ts'
]

const USAGE = `Usage: node config/scripts/bot-apps/slack-bot-names-auto.mjs <command>

  setup --notify <bot>   ask for the refresh token at a hidden prompt, store it, start the timer;
                         <bot> is told, at most once a day, when a run fails
  run                    what the timer does: fix bots that are new or renamed in Orca
  remove                 stop the timer and delete the stored key`

export function defaultPaths(home = homedir()) {
  const dir = join(home, '.local/state/epsilonkit/slack-names')
  return {
    dir,
    backups: join(home, '.local/state/epsilonkit/slack-manifests'),
    code: join(home, '.local/share/epsilonkit/slack-names'),
    units: join(home, '.config/systemd/user'),
    orca: join(home, '.config/orca/cli/bin/orca')
  }
}

/** Writes so that a crash leaves either the old file or the new one, never part of one. */
function writeDurably(file, content) {
  const next = `${file}.next`
  const sync = (path, flags) => {
    const fd = openSync(path, flags)
    fsyncSync(fd)
    closeSync(fd)
  }
  writeFileSync(next, content, { mode: 0o600 })
  sync(next, 'r+')
  renameSync(next, file)
  sync(dirname(file), 'r')
}

// Encrypted to this user on this machine, so a copied file or backup is useless elsewhere.
const systemdCreds = (action, input) =>
  execFileSync('systemd-creds', ['--user', `--name=${UNIT}`, action, '-', '-'], {
    input,
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: 30_000
  })

export function keyStore(dir, crypt = systemdCreds) {
  const file = join(dir, 'key.cred')
  const load = () => crypt('decrypt', readFileSync(file)).toString()
  return {
    exists: () => existsSync(file),
    load,
    save(token) {
      writeDurably(file, crypt('encrypt', token))
      if (load() !== token) {
        throw new Error('The stored key did not read back correctly')
      }
    }
  }
}

/** Holds the only right to use the key. SQLite drops the lock itself if the process dies. */
export async function withLock(dir, work) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'lock.db'), { timeout: 0 })
  try {
    try {
      db.exec('BEGIN EXCLUSIVE')
    } catch {
      return { busy: true }
    }
    return { value: await work() }
  } finally {
    db.close()
  }
}

/** Swaps the refresh token for a 12-hour access token. Slack replaces the refresh token too, so the new
 *  one is on disk before the access token is handed out. */
export async function renewKey(key, form) {
  const old = key.load()
  // A full disk or a broken key store must show before the old token is spent, not after.
  key.save(old)
  const answer = await form('tooling.tokens.rotate', { refresh_token: old })
  if (!answer.refresh_token || !answer.token) {
    throw new Error('Slack renewed the key but sent no new one')
  }
  key.save(answer.refresh_token)
  return { token: answer.token, team: answer.team_id }
}

const isDeadKey = (error) => error.code === 'invalid_refresh_token' || TOKEN_ERRORS.has(error.code)

function readState(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null
    }
    throw error
  }
}
const writeState = (dir, state) =>
  writeDurably(join(dir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`)

export function pendingBots(bots, state, now) {
  return slackBots(bots, { team: state.team }).filter((bot) => {
    const failed = state.failed[bot.appId]
    const waiting = failed?.name === bot.name && now - failed.at < RETRY_FAILED_APP_MS
    return state.done[bot.appId] !== bot.name && !waiting
  })
}

/** One timer run. True when nothing needs a person. */
export async function runOnce({ dir, backups, bots, key, slack, log, wait, now = Date.now }) {
  const state = readState(dir)
  if (!state) {
    log('Not set up.')
    return true
  }
  if (state.needsKey) {
    log('Slack no longer accepts the stored key. Run setup again with a new one.')
    return false
  }
  const pending = pendingBots(bots(), state, now())
  if (pending.length === 0) {
    return true
  }
  log(`${pending.length} Slack app${pending.length === 1 ? '' : 's'} to check.`)
  try {
    const { token } = await renewKey(key, slack(null, { form: true }))
    const stamp = new Date(now()).toISOString().replace(/[:.]/g, '-')
    const counts = await changeNames({
      targets: pending.map(botTarget),
      call: slack(token),
      apply: true,
      backupDir: join(backups, stamp),
      log,
      wait,
      onResult({ appId, label }, right) {
        delete state.failed[appId]
        if (right) {
          state.done[appId] = label
        } else {
          state.failed[appId] = { name: label, at: now() }
        }
        writeState(dir, state)
      }
    })
    return counts.failed === 0
  } catch (error) {
    if (isDeadKey(error)) {
      writeState(dir, { ...state, needsKey: true })
    }
    throw error
  }
}

/** Trades the typed token for a stored one, and proves it reaches this server's bots. */
export async function storeKey({ dir, bots, key, slack, typed, log }) {
  if (!/^xoxe-[\w-]+$/.test(typed)) {
    throw new Error(
      typed.startsWith('xoxe.xoxp-')
        ? 'That is the access token. Paste the refresh token, which starts with xoxe-'
        : 'That is not a refresh token. It starts with xoxe-'
    )
  }
  key.save(typed)
  try {
    const { token, team } = await renewKey(key, slack(null, { form: true }))
    const [first] = slackBots(bots(), { team })
    if (!team || !first) {
      throw new Error('No bot on this server has a Slack app in that key’s workspace')
    }
    await slack(token)('apps.manifest.export', { app_id: first.appId })
    writeState(dir, { team, done: {}, failed: {} })
    log(`The key works: it can read ${first.name}'s Slack app.`)
  } catch (error) {
    rmSync(join(dir, 'key.cred'), { force: true })
    rmSync(join(dir, 'state.json'), { force: true })
    throw error
  }
}

export function unitFiles({ code, orca }, { node, notify }) {
  if ([code, orca, node, notify].some((value) => !/^[\w./-]+$/.test(value))) {
    throw new Error('A path or bot id has a character a systemd unit cannot take plainly')
  }
  return {
    [`${UNIT}.service`]: `[Unit]
Description=Give new bots their First Last name in Slack (EPSILON-728)
OnFailure=${UNIT}-alert.service
[Service]
Type=oneshot
UMask=0077
Nice=10
TimeoutStartSec=2h
ExecStart=${node} --no-warnings ${join(code, INSTALLED[0])} run
`,
    [`${UNIT}.timer`]: `[Unit]
Description=Look for new bots every 15 minutes (EPSILON-728)
[Timer]
OnCalendar=*:0/15
RandomizedDelaySec=60
[Install]
WantedBy=timers.target
`,
    [`${UNIT}-alert.service`]: `[Unit]
Description=Say that the Slack name job failed, at most once a day
StartLimitIntervalSec=1d
StartLimitBurst=1
[Service]
Type=oneshot
ExecStart=${orca} orchestration send --to bot:${notify} --type handoff --subject "The Slack name job failed" --body "A run of ${UNIT} failed (EPSILON-728). See why with: journalctl --user -u ${UNIT} -n 30"
`
  }
}

const systemctl = (...args) => execFileSync('systemctl', ['--user', ...args], { stdio: 'pipe' })

function install(paths, notify) {
  const units = unitFiles(paths, { node: process.execPath, notify })
  for (const file of INSTALLED) {
    const to = join(paths.code, file)
    mkdirSync(dirname(to), { recursive: true, mode: 0o700 })
    copyFileSync(join(REPO, file), to)
  }
  mkdirSync(paths.units, { recursive: true })
  for (const [name, content] of Object.entries(units)) {
    writeFileSync(join(paths.units, name), content)
  }
  systemctl('daemon-reload')
  systemctl('enable', '--now', `${UNIT}.timer`)
}

function uninstall(paths) {
  if (existsSync(join(paths.units, `${UNIT}.timer`))) {
    systemctl('disable', '--now', `${UNIT}.timer`)
    systemctl('stop', `${UNIT}.service`)
  }
  for (const name of [`${UNIT}.service`, `${UNIT}.timer`, `${UNIT}-alert.service`]) {
    rmSync(join(paths.units, name), { force: true })
  }
  systemctl('daemon-reload')
  rmSync(paths.dir, { recursive: true, force: true })
  rmSync(paths.code, { recursive: true, force: true })
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { notify: { type: 'string' }, state: { type: 'string' } }
  })
  const paths = defaultPaths()
  const log = console.log
  const shared = {
    ...paths,
    key: keyStore(paths.dir),
    bots: () => readBots(values.state ?? defaultStatePath()),
    slack: (token, options) => slackClient(token, { log, ...options }),
    log
  }
  const command = positionals.length === 1 ? positionals[0] : ''
  if (command === 'run') {
    const { busy, value } = await withLock(paths.dir, () => runOnce(shared))
    if (busy) {
      log('Another run is using the key.')
    }
    process.exitCode = busy || value ? 0 : 1
  } else if (command === 'setup' && values.notify) {
    // Checked first: a bad value must not cost the person their token.
    unitFiles(paths, { node: process.execPath, notify: values.notify })
    const typed = await askHidden('Slack configuration refresh token (hidden): ')
    const { busy } = await withLock(paths.dir, () => storeKey({ ...shared, typed }))
    if (busy) {
      throw new Error('A run is using the current key. Try again when it has finished.')
    }
    install(paths, values.notify)
    log('On. New bots get their Slack name within about 15 minutes of connecting.')
  } else if (command === 'remove') {
    uninstall(paths)
    log('Off. The timer and the stored key are gone from this server.')
  } else {
    console.error(USAGE)
    process.exitCode = 2
  }
}

if (process.argv[1] === import.meta.filename) {
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
