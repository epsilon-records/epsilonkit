import { readFile, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EKID_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-managed-launch-env'
import {
  consumeEkidStartupQualification,
  isQualifiableEkidSlot,
  ekidStartupQualificationKey,
  ekidStartupQualificationUnchangedBy,
  recordEkidStartupQualification
} from './ekid-startup-qualification'
import { createQualifiableEkidSlot } from './testing/qualifiable-ekid-slot-fixture'

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()))
})

/** Same length and same mtime: only the inode change time tells the files apart. */
async function rewriteInPlace(path: string): Promise<void> {
  const before = await stat(path)
  const text = await readFile(path, 'utf8')
  await writeFile(path, text.replace(/^\/\//, '/*').replace(/\n$/, '*'))
  await utimes(path, before.atime, before.mtime)
}

describe('startup qualification of a standalone slot', () => {
  it('admits only a slot directly under the serving profile, or a managed one', async () => {
    const { userDataPath, slotDir } = await createQualifiableEkidSlot()
    const profile = { ORCA_USER_DATA: userDataPath }

    expect(await isQualifiableEkidSlot(slotDir, profile, undefined)).toBe(true)
    expect(
      await isQualifiableEkidSlot(
        slotDir,
        { ORCA_USER_DATA: join(userDataPath, 'other') },
        undefined
      )
    ).toBe(false)
    expect(
      await isQualifiableEkidSlot(
        join(userDataPath, '.orca-remote', 'runtimes'),
        profile,
        undefined
      )
    ).toBe(false)
    expect(await isQualifiableEkidSlot('/opt/epsilonkit-server/ekid', profile, undefined)).toBe(
      false
    )

    // A data root configured through a link owns the same slots, whichever spelling the slot has.
    const alias = `${userDataPath}-alias`
    await symlink(userDataPath, alias)
    cleanups.push(() => rm(alias, { force: true }))
    const aliased = { ORCA_USER_DATA: alias }
    expect(await isQualifiableEkidSlot(slotDir, aliased, undefined)).toBe(true)
    expect(
      await isQualifiableEkidSlot(
        join(alias, '.orca-remote', basename(slotDir)),
        profile,
        undefined
      )
    ).toBe(true)
    expect(await isQualifiableEkidSlot('/opt/epsilonkit-server/ekid', aliased, undefined)).toBe(
      false
    )
    expect(
      await isQualifiableEkidSlot(
        '/opt/epsilonkit-server/ekid',
        { [EKID_MANAGED_ACTIVATION_ROOT_ENV]: '/x' },
        undefined
      )
    ).toBe(true)
  })

  it('vouches once for a slot the full check left untouched', async () => {
    const { slotDir, version } = await createQualifiableEkidSlot()

    const { key } = await ekidStartupQualificationUnchangedBy(
      slotDir,
      version,
      async () => 'checked'
    )
    expect(key).not.toBeNull()
    await recordEkidStartupQualification(slotDir, key!)

    const atLaunch = await ekidStartupQualificationKey(slotDir, version)
    expect(await consumeEkidStartupQualification(slotDir, atLaunch)).toBe(true)
    expect(await consumeEkidStartupQualification(slotDir, atLaunch)).toBe(false)
  })

  it('does not vouch when a file changed while the full check ran', async () => {
    const { slotDir, version, artifacts } = await createQualifiableEkidSlot()

    const { key } = await ekidStartupQualificationUnchangedBy(slotDir, version, () =>
      rewriteInPlace(join(slotDir, artifacts[0]))
    )

    expect(key).toBeNull()
  })

  it.each(['artifact', 'runtime', 'environment'] as const)(
    'requires the full check again after the %s changes',
    async (changed) => {
      const { slotDir, version, artifacts, userDataPath } = await createQualifiableEkidSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      const env = { TMPDIR: '/tmp/one' }
      await recordEkidStartupQualification(
        slotDir,
        await ekidStartupQualificationKey(slotDir, version, env, runtime)
      )

      if (changed === 'artifact') {
        await rewriteInPlace(join(slotDir, artifacts.at(-1)!))
      } else if (changed === 'runtime') {
        await rewriteInPlace(runtime)
      }
      const atLaunch = await ekidStartupQualificationKey(
        slotDir,
        version,
        changed === 'environment' ? { TMPDIR: '/tmp/two' } : env,
        runtime
      )

      expect(await consumeEkidStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )

  it.each([
    ['ORCA_USE_RUST_PTY_HOST', { ORCA_USE_RUST_PTY_HOST: '1' }, { ORCA_USE_RUST_PTY_HOST: '0' }],
    [
      'ORCA_TERMINAL_HOST_BIN',
      { ORCA_TERMINAL_HOST_BIN: '/a/epsilonkit-terminal-host' },
      { ORCA_TERMINAL_HOST_BIN: '/b/epsilonkit-terminal-host' }
    ]
  ] as const)(
    'invalidates qualification when %s changes',
    async (_name, initialEnv, changedEnv) => {
      const { slotDir, version, userDataPath } = await createQualifiableEkidSlot()
      const runtime = join(userDataPath, 'node')
      await writeFile(runtime, '// runtime 1\n')
      await recordEkidStartupQualification(
        slotDir,
        await ekidStartupQualificationKey(slotDir, version, initialEnv, runtime)
      )

      const atLaunch = await ekidStartupQualificationKey(slotDir, version, changedEnv, runtime)
      expect(await consumeEkidStartupQualification(slotDir, atLaunch)).toBe(false)
    }
  )
})
