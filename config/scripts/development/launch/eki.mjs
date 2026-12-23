#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { createRequire } from 'node:module'

// Keep inherited EpsilonKit sessions and tools that default to ~/.orca out of this dev instance.
const root = resolve(import.meta.dirname, '../../../..')
const override = process.env.EPSILONKIT_HOME
if (override && !isAbsolute(override)) {
  console.error('EPSILONKIT_HOME must be an absolute path')
  process.exit(1)
}
const home = resolve(override || join(homedir(), '.epsilonkit'))
const config = join(home, '.config')
const profile = join(config, 'eki-dev')
mkdirSync(profile, { recursive: true, mode: 0o700 })
const env = { ...process.env }
for (const key of Object.keys(env)) {
  if (key.startsWith('EPSILONKIT_') || key === 'ELECTRON_RUN_AS_NODE') {
    delete env[key]
  }
}
// Background launches must stay hidden even when started from another session.
if (process.env.ORCA_BACKGROUND_LAUNCH === '1') {
  env.ORCA_BACKGROUND_LAUNCH = '1'
}
Object.assign(env, {
  HOME: home,
  USERPROFILE: home,
  EPSILONKIT_HOME: home,
  XDG_CONFIG_HOME: config,
  XDG_CACHE_HOME: join(home, '.cache'),
  XDG_DATA_HOME: join(home, '.local/share'),
  XDG_STATE_HOME: join(home, '.local/state'),
  ORCA_DEV_USER_DATA_PATH: profile,
  ORCA_USER_DATA_PATH: profile,
  ORCA_CLI_COMMAND: import.meta.filename,
  ORCA_DEV_REPO_ROOT: root
})
const args = process.argv.slice(2)
if (args[0] === 'tui') {
  const target = resolve(process.env.CARGO_TARGET_DIR || join(root, 'native/epsilonkit-tui/target'))
  const binary = join(
    target,
    'release',
    process.platform === 'win32' ? 'epsilonkit-tui.exe' : 'epsilonkit-tui'
  )
  const tui = spawnSync(binary, args.slice(1), {
    env: {
      ...process.env,
      EPSILONKIT_NODE: process.execPath,
      EPSILONKIT_CLI: import.meta.filename,
      EPSILONKIT_HOME: home
    },
    stdio: 'inherit'
  })
  if (tui.error) {
    console.error(tui.error.message)
    console.error(
      'Build with cargo build --release --locked --manifest-path native/epsilonkit-tui/Cargo.toml'
    )
  }
  process.exit(tui.status ?? 1)
}
const desktop = args[0] === '--desktop'
const electron = createRequire(import.meta.url)('electron')
env.ORCA_APP_EXECUTABLE = electron
env.ORCA_APP_EXECUTABLE_NEEDS_APP_ROOT = '1'
const result = spawnSync(
  desktop ? electron : process.execPath,
  desktop ? [root, ...args.slice(1)] : [join(root, 'out/cli/index.js'), ...args],
  { env, stdio: 'inherit' }
)
if (result.error) {
  throw result.error
}
if (result.signal) {
  process.kill(process.pid, result.signal)
}
process.exitCode = result.status ?? 1
