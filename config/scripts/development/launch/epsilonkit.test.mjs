import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
