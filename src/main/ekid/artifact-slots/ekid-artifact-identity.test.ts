import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listEkidArtifactFilenames, readEkidArtifactIdentity } from './ekid-artifact-identity'
import { ekidStandaloneArtifactFilenames } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-artifacts'
import { computeEkidFullVersion } from '../../../../config/scripts/ekid-distribution/server-bundle/ekid-artifact-version.mjs'

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function seedStandaloneSlot(target: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ekid-standalone-identity-'))
  dirs.push(dir)
  for (const filename of ekidStandaloneArtifactFilenames(target, null)) {
    const filePath = join(dir, filename)
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, filename === '.server-target' ? `${target}\n` : `content:${filename}\n`)
  }
  return dir
}

describe('standalone ekid artifact identity without mobile-web/manifest.json', () => {
  it('enumerates CLI, workers, native helpers, and assets when mobile-web manifest is absent', async () => {
    const dir = seedStandaloneSlot('linux-x64-glibc')
    const filenames = await listEkidArtifactFilenames(dir)

    expect(filenames).toContain('ekid')
    expect(filenames).toContain('out/cli/index.js')
    expect(filenames).toContain('out/package.json')
    expect(filenames).toContain('daemon-entry.js')
    expect(filenames).toContain('session-scanner-service-entry.js')
    expect(filenames).toContain('bin/epsilonkit-terminal-host')
    expect(filenames).toContain('bin/epsilonkit-sidecar')
    expect(filenames).toContain('bin/journal-file-lock')
    expect(filenames).toContain('bin/epsilonkit-provider-exec')
    expect(filenames).toContain('ripgrep/linux-x64/rg')
    expect(filenames).not.toContain('out/mobile-web/manifest.json')
  })

  it('includes Windows addons and ConPTY files when mobile-web manifest is absent', async () => {
    const dir = seedStandaloneSlot('win32-x64')
    const filenames = await listEkidArtifactFilenames(dir)

    expect(filenames).toContain('ekid.exe')
    expect(filenames).toContain('windows-process-tree.node')
    expect(filenames).toContain('windows-security.node')
    expect(filenames).toContain('windows-registry.node')
    expect(filenames).toContain('bin/eki.exe')
    expect(filenames).toContain('bin/conpty/conpty.dll')
    expect(filenames).toContain('bin/conpty/OpenConsole.exe')
  })

  it('matches computeEkidFullVersion and changes when a worker or CLI file changes', async () => {
    const dir = seedStandaloneSlot('darwin-arm64')
    const builtVersion = computeEkidFullVersion(dir, {
      target: 'darwin-arm64',
      agentBrowserFilename: null,
      standalone: true
    })
    const readVersion = await readEkidArtifactIdentity(dir)
    expect(readVersion).toBe(builtVersion)

    writeFileSync(join(dir, 'out/cli/index.js'), 'mutated-cli\n')
    const mutatedVersion = await readEkidArtifactIdentity(dir)
    expect(mutatedVersion).not.toBe(readVersion)
  })
})
