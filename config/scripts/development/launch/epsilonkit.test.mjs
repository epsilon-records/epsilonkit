import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'

it('rejects a relative EPSILONKIT_HOME before creating a directory in cwd', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'epsilonkit-launch-'))
  try {
    const result = spawnSync(
      process.env.ORCA_TEST_NODE_EXECUTABLE ?? process.execPath,
      [join(import.meta.dirname, 'epsilonkit.mjs')],
      {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, HOME: cwd, USERPROFILE: cwd, EPSILONKIT_HOME: 'relative-home' }
      }
    )
    expect(readdirSync(cwd)).toEqual([])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/EPSILONKIT_HOME.*absolute/)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

it.each(['absolute', 'empty', 'unset'])(
  'isolates the background profile with %s EPSILONKIT_HOME',
  (mode) => {
    const root = mkdtempSync(join(tmpdir(), 'epsilonkit-launch-'))
    try {
      const launcher = join(root, 'config/scripts/development/launch/epsilonkit.mjs')
      const home = join(root, mode === 'absolute' ? 'home' : '.epsilonkit')
      mkdirSync(dirname(launcher), { recursive: true })
      copyFileSync(join(import.meta.dirname, 'epsilonkit.mjs'), launcher)
      // Use Node as the desktop executable so the test never opens a window.
      mkdirSync(join(root, 'node_modules/electron'), { recursive: true })
      writeFileSync(
        join(root, 'node_modules/electron/index.js'),
        'module.exports = process.execPath'
      )
      writeFileSync(
        join(root, 'index.js'),
        'console.log(JSON.stringify([process.env.ORCA_BACKGROUND_LAUNCH, process.env.ORCA_SESSION_ID, process.env.ORCA_USER_DATA_PATH]))'
      )
      const result = execFileSync(
        process.env.ORCA_TEST_NODE_EXECUTABLE ?? process.execPath,
        [launcher, '--desktop'],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            HOME: root,
            USERPROFILE: root,
            EPSILONKIT_HOME: mode === 'absolute' ? home : mode === 'empty' ? '' : undefined,
            ORCA_BACKGROUND_LAUNCH: '1',
            ORCA_SESSION_ID: 'parent',
            ORCA_USER_DATA_PATH: join(root, 'orca')
          }
        }
      )
      expect(JSON.parse(result)).toEqual(['1', null, join(home, '.config', 'epsilonkit-dev')])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
)

it('routes CLI arguments and nested commands to this checkout despite inherited Orca settings', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'epsilonkit-cli-')))
  try {
    const launcher = join(root, 'config/scripts/development/launch/epsilonkit.mjs')
    const home = join(root, 'kit home')
    const profile = join(home, '.config', 'epsilonkit-dev')
    const cli = join(root, 'out/cli/index.js')
    const electron = join(root, 'node_modules/electron/index.js')
    for (const file of [launcher, cli, electron]) {
      mkdirSync(dirname(file), { recursive: true })
    }
    copyFileSync(join(import.meta.dirname, 'epsilonkit.mjs'), launcher)
    writeFileSync(electron, 'module.exports = process.execPath')
    writeFileSync(
      cli,
      `
      const e = process.env
      console.log(JSON.stringify({
        args: process.argv.slice(2),
        home: e.HOME, config: e.XDG_CONFIG_HOME,
        profile: e.ORCA_USER_DATA_PATH, devProfile: e.ORCA_DEV_USER_DATA_PATH,
        command: e.ORCA_CLI_COMMAND, repo: e.ORCA_DEV_REPO_ROOT,
        parent: e.ORCA_SESSION_ID, runtime: e.ORCA_RUNTIME_ID,
        nodeMode: e.ELECTRON_RUN_AS_NODE
      }))
    `
    )
    const args = ['worktree', 'show', 'name:two words', '--json']
    const output = execFileSync(
      process.env.ORCA_TEST_NODE_EXECUTABLE ?? process.execPath,
      [launcher, ...args],
      {
        cwd: tmpdir(),
        encoding: 'utf8',
        env: {
          ...process.env,
          EPSILONKIT_HOME: home,
          XDG_CONFIG_HOME: root,
          ORCA_USER_DATA_PATH: root,
          ORCA_DEV_USER_DATA_PATH: root,
          ORCA_CLI_COMMAND: 'orca',
          ORCA_DEV_REPO_ROOT: home,
          ORCA_SESSION_ID: 'parent',
          ORCA_RUNTIME_ID: 'foreign',
          ELECTRON_RUN_AS_NODE: '1'
        }
      }
    )
    expect(JSON.parse(output)).toEqual({
      args,
      home,
      config: join(home, '.config'),
      profile,
      devProfile: profile,
      command: launcher,
      repo: root
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
