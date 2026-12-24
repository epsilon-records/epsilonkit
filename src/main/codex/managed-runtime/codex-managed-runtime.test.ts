import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import {
  resolveInstalledRuntimeRelease,
  writeRuntimeReleaseReceipt
} from '../../node-runtime/managed-runtime-release'
import { codexPackageExecutables } from './codex-managed-runtime'

it('rejects an older Codex receipt that omitted an execution dependency', async () => {
  const root = await mkdtemp(join(tmpdir(), 'epsilonkit-codex-'))
  try {
    const pin = {
      version: '0.179.0',
      url: 'https://downloads.invalid/codex.tar.gz',
      archiveSha256: 'a'.repeat(64),
      archiveBytes: 123,
      format: 'tar.gz' as const,
      executables: codexPackageExecutables()
    }
    const folder = join(root, pin.version)
    const cli = pin.executables[0]
    await mkdir(dirname(join(folder, cli)), { recursive: true })
    await writeFile(join(folder, cli), 'fixture', { mode: 0o755 })
    const old = { ...pin, executables: [cli] }
    await writeRuntimeReleaseReceipt(folder, old)
    expect(resolveInstalledRuntimeRelease(root, old).release?.current).toBe(true)
    expect(resolveInstalledRuntimeRelease(root, pin)).toMatchObject({
      release: null,
      broken: [pin.version]
    })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('requires the complete platform-specific Codex toolchain', () => {
  const common = ['bin/codex', 'bin/codex-code-mode-host', 'codex-path/rg']
  expect(codexPackageExecutables('darwin')).toEqual(expect.arrayContaining(common))
  expect(codexPackageExecutables('linux')).toEqual(
    expect.arrayContaining([...common, 'codex-resources/bwrap'])
  )
  expect(codexPackageExecutables('win32')).toEqual(
    expect.arrayContaining([
      ...common.map((file) => `${file}.exe`),
      'codex-resources/codex-command-runner.exe',
      'codex-resources/codex-windows-sandbox-setup.exe'
    ])
  )
})
