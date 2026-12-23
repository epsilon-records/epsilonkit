import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ekidPendingActivationPath } from '../../../shared/remote-runtime/serve-supervisor/ekid-supervised-update-handoff'
import {
  classifyStandaloneEkidInstall,
  configureEkidRemoteUpdaterForLaunch,
  ekidRemoteUpdaterLaunchArch,
  writePendingEkidActivationIntent
} from './ekid-remote-updater-eligibility'
import {
  getRemoteServerUpdaterSnapshot,
  resetRemoteServerUpdaterForTests
} from '../../runtime/hosts/management/remote-server-updater'

const roots: string[] = []
beforeEach(resetRemoteServerUpdaterForTests)
afterEach(async () => {
  resetRemoteServerUpdaterForTests()
  while (roots.length > 0) {
    await rm(roots.pop()!, { recursive: true, force: true })
  }
})

async function basePackage(versionFile: string): Promise<{ installRoot: string; data: string }> {
  const root = await mkdtemp(join(tmpdir(), 'ekid-eligibility-'))
  roots.push(root)
  await mkdir(join(root, 'epsilonkit-server', 'bin'), { recursive: true })
  await mkdir(join(root, 'epsilonkit-server', 'ekid'))
  await writeFile(join(root, 'epsilonkit-server', 'bin', 'epsilonkit-ide'), '#!/bin/sh\n')
  await writeFile(join(root, 'epsilonkit-server', 'VERSION'), versionFile)
  return { installRoot: join(root, 'epsilonkit-server', 'ekid'), data: join(root, 'data') }
}

describe('classifyStandaloneEkidInstall', () => {
  const identity = 'epsilonkit 1.4.300\nekid 0.1.0+aaaaaaaaaaaa\ntarget linux-x64-glibc\n'

  it('tells a Node package, a Bun package and an unreadable manifest apart', async () => {
    const node = await basePackage(`${identity}node 24.1.0\n`)
    const bun = await basePackage(`${identity}runtime standalone-bun\n`)
    const invalid = await basePackage(`${identity}runtime something-else\n`)

    await expect(classifyStandaloneEkidInstall(node.installRoot, node.data)).resolves.toBe(
      'node-tarball'
    )
    await expect(classifyStandaloneEkidInstall(bun.installRoot, bun.data)).resolves.toBe(
      'standalone-bun'
    )
    await expect(classifyStandaloneEkidInstall(invalid.installRoot, invalid.data)).resolves.toBe(
      'none'
    )
  })

  it('recognizes a slot only once this profile has activated or journaled it', async () => {
    const { data } = await basePackage(identity)
    const slot = join(data, '.orca-remote', 'ekid-0.1.0+bbbbbbbbbbbb')
    await mkdir(slot, { recursive: true })

    await expect(classifyStandaloneEkidInstall(slot, data)).resolves.toBe('none')
    await writeFile(join(data, '.orca-remote', 'ekid-active.json'), '{}')
    await expect(classifyStandaloneEkidInstall(slot, data)).resolves.toBe('activated-slot')

    // The server sees its own root with links resolved while the data root keeps its configured spelling.
    const alias = join(data, '..', 'data-alias')
    await symlink(data, alias, 'junction')
    await expect(classifyStandaloneEkidInstall(await realpath(slot), alias)).resolves.toBe(
      'activated-slot'
    )
  })
})

describe('ekidRemoteUpdaterLaunchArch', () => {
  it('allows supervised Linux x64 launches and gates arm64 off', () => {
    expect(
      ekidRemoteUpdaterLaunchArch({
        platform: 'linux',
        arch: 'x64',
        supervisorOwned: true,
        managed: false
      })
    ).toBe('x64')
    expect(
      ekidRemoteUpdaterLaunchArch({
        platform: 'linux',
        arch: 'arm64',
        supervisorOwned: true,
        managed: false
      })
    ).toBeNull()
  })

  it('marks supervised-but-ineligible standalone launches as manualOnly without system-package copy', async () => {
    const { installRoot, data } = await basePackage('epsilonkit 1.4.300\n')
    await configureEkidRemoteUpdaterForLaunch(
      {
        platform: 'linux',
        arch: 'arm64',
        supervisorOwned: false,
        supervised: true,
        managed: false
      },
      { userDataPath: data, installRoot, getShutdownTrigger: () => null }
    )
    expect((await getRemoteServerUpdaterSnapshot('rt-1')).support).toEqual({
      installMode: 'unsupported-headless-serve',
      automatic: false,
      reason: 'updater-unavailable',
      manualOnly: true
    })

    await configureEkidRemoteUpdaterForLaunch(
      {
        platform: 'linux',
        arch: 'x64',
        supervisorOwned: false,
        supervised: false,
        managed: false
      },
      { userDataPath: data, installRoot, getShutdownTrigger: () => null }
    )
    expect((await getRemoteServerUpdaterSnapshot('rt-2')).support).toEqual({
      installMode: 'unsupported-headless-serve',
      automatic: false,
      reason: 'manual-service-update-required'
    })
  })
})

describe('writePendingEkidActivationIntent', () => {
  const intent = {
    schemaVersion: 1,
    candidateVersion: '0.1.0+aaaaaaaaaaaa',
    candidateAppVersion: '1.4.301',
    buildHash: '0123456789abcdef',
    fromVersion: '1.4.300',
    requestedAt: '2026-01-01T00:00:00.000Z',
    incumbentPid: 4242
  } as const

  it('publishes nothing when the host stops while the request is being written', async () => {
    const { data } = await basePackage('epsilonkit 1.4.300\n')
    const stop = new AbortController()

    const writing = writePendingEkidActivationIntent(data, intent, stop.signal)
    stop.abort(new Error('This server is stopping.'))

    await expect(writing).rejects.toThrow(/stopping/)
    expect(existsSync(ekidPendingActivationPath(data))).toBe(false)
    await expect(readdir(join(data, '.orca-remote'))).resolves.toEqual([])
  })

  it('withdraws the request when the stop lands after the publish check has answered', async () => {
    const { data } = await basePackage('epsilonkit 1.4.300\n')
    let reads = 0
    // Running at the publish check, stopped by the time the rename is done.
    const stop = {
      get aborted(): boolean {
        reads += 1
        return reads > 1
      },
      throwIfAborted(): void {
        if (reads > 1) {
          throw new Error('This server is stopping.')
        }
      }
    }

    await expect(writePendingEkidActivationIntent(data, intent, stop)).rejects.toThrow(/stopping/)

    await expect(readdir(join(data, '.orca-remote'))).resolves.toEqual([])
  })

  it('publishes the whole request when nothing stops it', async () => {
    const { data } = await basePackage('epsilonkit 1.4.300\n')

    await writePendingEkidActivationIntent(data, intent, new AbortController().signal)

    expect(JSON.parse(await readFile(ekidPendingActivationPath(data), 'utf8'))).toEqual({
      schemaVersion: 1,
      candidateVersion: '0.1.0+aaaaaaaaaaaa',
      candidateAppVersion: '1.4.301',
      buildHash: '0123456789abcdef',
      fromVersion: '1.4.300',
      requestedAt: '2026-01-01T00:00:00.000Z',
      incumbentPid: 4242
    })
  })
})
