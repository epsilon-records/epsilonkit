import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  chmodSync,
  readFileSync,
  symlinkSync,
  readlinkSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { removeTreeSync } from '../../../shared/file-write/windows-transient-lock-removal'
import { CliInstaller } from '../cli-installer'

describe('Windows CLI PATH registration with quoted entries', () => {
  it('recognizes, avoids duplicating, and removes quoted user PATH entries', async () => {
    const root = mkdtempSync(join(tmpdir(), 'eki-cli-path-'))
    try {
      const localAppData = join(root, 'John Smith', 'Local')
      const resourcesPath = join(localAppData, 'Programs', 'EpsilonKit', 'resources')
      const binDir = join(resourcesPath, 'bin')
      mkdirSync(binDir, { recursive: true })
      writeFileSync(join(binDir, 'epsilonkit.exe'), 'stub')

      let registryPath = `"%LOCALAPPDATA%\\Programs\\EpsilonKit\\resources\\bin\\";C:\\Tools`
      const written: [string, boolean][] = []
      const installer = new CliInstaller({
        platform: 'win32',
        isPackaged: true,
        resourcesPath,
        userDataPath: join(root, 'userData'),
        execPath: join(root, 'EpsilonKit.exe'),
        appPath: root,
        homePath: root,
        localAppDataPath: localAppData,
        userPathReader: async () => ({ state: 'success', value: registryPath, expandable: true }),
        userPathWriter: async (next, expandable) => {
          written.push([next, expandable])
          registryPath = next
        },
        userPathCacheInvalidator: () => {},
        windowsEnvironment: { LOCALAPPDATA: localAppData }
      })

      expect(await installer.getStatus()).toMatchObject({
        state: 'installed',
        commandName: 'epsilonkit',
        commandPath: join(binDir, 'epsilonkit.exe'),
        pathConfigured: true
      })

      await installer.install()
      expect(written).toEqual([])

      registryPath = `"${binDir}";"C:\\Program Files\\Tools"`
      await installer.remove()
      // The REG_EXPAND_SZ type must survive the write, or Windows stops expanding %VAR% entries.
      expect(written).toEqual([['"C:\\Program Files\\Tools"', true]])
    } finally {
      removeTreeSync(root)
    }
  })
})

it.skipIf(process.platform === 'win32')(
  'isolates the macOS fallback command from EpsilonKit',
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'epsilonkit-mac-'))
    try {
      const contents = join(root, 'EpsilonKit.app', 'Contents')
      const resourcesPath = join(contents, 'Resources')
      const bin = join(root, '.local', 'bin')
      const launcher = join(resourcesPath, 'bin', 'epsilonkit')
      const execPath = join(contents, 'MacOS', 'EpsilonKit')
      for (const dir of [bin, join(resourcesPath, 'bin'), join(contents, 'MacOS')]) {
        mkdirSync(dir, { recursive: true })
      }
      copyFileSync('resources/darwin/bin/eki', launcher)
      chmodSync(launcher, 0o755)
      writeFileSync(execPath, '#!/bin/sh\ntest -z "$ORCA_SESSION_ID" && echo "$2"\n', {
        mode: 0o755
      })
      const foreign = join(bin, 'epsilonkit')
      writeFileSync(foreign, '#!/bin/sh\nexit 1\n', { mode: 0o755 })
      const installer = new CliInstaller({
        platform: 'darwin',
        isPackaged: true,
        resourcesPath,
        execPath,
        appPath: contents,
        homePath: root,
        userDataPath: root,
        localAppDataPath: root,
        processPathEnv: bin,
        defaultMacCommandPath: join(root, 'missing', 'epsilonkit')
      })
      const commandPath = join(bin, 'epsilonkit')
      expect((await installer.getStatus()).commandPath).toBe(commandPath)
      expect(await installer.install()).toMatchObject({
        commandPath,
        commandName: 'epsilonkit',
        state: 'installed'
      })
      expect(
        execFileSync(commandPath, ['open'], {
          encoding: 'utf8',
          env: {
            HOME: root,
            PATH: process.env.PATH,
            ORCA_CLI_COMMAND: foreign,
            ORCA_SESSION_ID: 'foreign'
          }
        })
      ).toBe('open\n')
      await installer.remove()
      expect(readFileSync(foreign, 'utf8')).toBe('#!/bin/sh\nexit 1\n')
    } finally {
      removeTreeSync(root)
    }
  }
)

describe.skipIf(process.platform !== 'linux')('Linux packaged CLI ownership', () => {
  it.each([true, false])(
    'keeps package and EpsilonKit links intact (package link present: %s)',
    async (managed) => {
      const home = mkdtempSync(join(tmpdir(), 'epsilonkit-package-'))
      try {
        const resourcesPath = join(home, 'opt/EpsilonKit/resources')
        const bin = join(home, 'usr/bin')
        const local = join(home, '.local/bin')
        for (const dir of [bin, local, join(resourcesPath, 'bin')]) {
          mkdirSync(dir, { recursive: true })
        }
        const launcher = join(resourcesPath, 'bin/eki')
        writeFileSync(launcher, '#!/bin/sh\n', { mode: 0o755 })
        const system = join(bin, 'epsilonkit')
        if (managed) {
          symlinkSync(launcher, system)
        }
        const epsilonkit = join(local, 'epsilonkit')
        const ide = join(local, 'epsilonkit-ide')
        symlinkSync('/opt/EpsilonKit/resources/bin/eki', epsilonkit)
        symlinkSync('/opt/EpsilonKit/resources/bin/epsilonkit-ide', ide)
        const installer = new CliInstaller({
          platform: 'linux',
          isPackaged: true,
          resourcesPath,
          homePath: home,
          userDataPath: home,
          execPath: join(home, 'opt/EpsilonKit/epsilonkit-ide'),
          appPath: home,
          localAppDataPath: home,
          appImagePath: null,
          processPathEnv: [local, bin].join(':')
        })
        const commandPath = managed ? system : join(local, 'epsilonkit')
        expect((await installer.getStatus()).commandPath).toBe(commandPath)
        expect(await installer.install()).toMatchObject({
          commandPath,
          state: 'installed',
          commandName: 'epsilonkit',
          pathConfigured: true
        })
        expect(readlinkSync(commandPath)).toBe(launcher)
        expect((await installer.remove()).state).toBe(managed ? 'installed' : 'not_installed')
        expect(readlinkSync(epsilonkit)).toBe('/opt/EpsilonKit/resources/bin/eki')
        expect(readlinkSync(ide)).toBe('/opt/EpsilonKit/resources/bin/epsilonkit-ide')
      } finally {
        removeTreeSync(home)
      }
    }
  )
})
