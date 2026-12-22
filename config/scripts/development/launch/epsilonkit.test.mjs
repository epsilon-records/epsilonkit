import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'

it('preserves background launch without inheriting the parent Orca session', () => {
  const root = mkdtempSync(join(tmpdir(), 'epsilonkit-launch-'))
  try {
    const launcher = join(root, 'config/scripts/development/launch/epsilonkit.mjs')
    const home = join(root, 'home')
    mkdirSync(dirname(launcher), { recursive: true })
    copyFileSync(join(import.meta.dirname, 'epsilonkit.mjs'), launcher)
    // Use Node as the desktop executable so the test never opens a window.
    mkdirSync(join(root, 'node_modules/electron'), { recursive: true })
    writeFileSync(join(root, 'node_modules/electron/index.js'), 'module.exports = process.execPath')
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
          EPSILONKIT_HOME: home,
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
})

it('rejects a relative profile before writing to the working directory', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'epsilonkit-relative-'))
  try {
    const result = spawnSync(
      process.env.ORCA_TEST_NODE_EXECUTABLE ?? process.execPath,
      [join(import.meta.dirname, 'epsilonkit.mjs'), '--version'],
      { cwd, encoding: 'utf8', env: { ...process.env, EPSILONKIT_HOME: 'relative' } }
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('EPSILONKIT_HOME must be an absolute path')
    expect(existsSync(join(cwd, 'relative'))).toBe(false)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
