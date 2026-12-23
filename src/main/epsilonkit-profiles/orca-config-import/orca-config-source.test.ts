import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  defaultOrcaDataDirectory,
  OrcaConfigSourceError,
  readOrcaConfigSnapshot
} from './orca-config-source'

const roots: string[] = []

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'orca-config-import-'))
  roots.push(root)
  return root
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, JSON.stringify(value), 'utf8')
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop()!, { recursive: true, force: true })
  }
})

describe('readOrcaConfigSnapshot', () => {
  it('reads settings and ui from a profile legacy state file, ignoring credentials beside it', async () => {
    const root = makeRoot()
    writeJson(join(root, 'orca-profile-index.json'), {
      schemaVersion: 1,
      activeProfileId: 'local-default',
      profiles: []
    })
    writeJson(join(root, 'profiles', 'local-default', 'orca-data.json'), {
      settings: { theme: 'dark' },
      ui: { groupBy: 'repo' },
      repos: [{ id: 'repo-1' }],
      sshTargets: [{ id: 'host-1' }]
    })
    // Credential files must never be read even when present in the folder.
    writeJson(join(root, 'profiles', 'local-default', 'account-session.json.enc'), {
      token: 'do-not-read'
    })
    writeJson(join(root, 'orca-e2ee-keypair.json'), { privateKey: 'do-not-read' })

    const snapshot = await readOrcaConfigSnapshot(root)

    expect(snapshot.kind).toBe('legacy-json')
    expect(snapshot.settings).toEqual({ theme: 'dark' })
    expect(snapshot.ui).toEqual({ groupBy: 'repo' })
    expect(snapshot).not.toHaveProperty('repos')
  })

  it('reads a directly chosen profile state JSON file', async () => {
    const root = makeRoot()
    const file = join(root, 'export.json')
    writeJson(file, { settings: { terminalFontSize: 18 }, ui: { groupBy: 'none' } })

    const snapshot = await readOrcaConfigSnapshot(file)

    expect(snapshot.kind).toBe('json')
    expect(snapshot.settings).toEqual({ terminalFontSize: 18 })
    expect(snapshot.ui).toEqual({ groupBy: 'none' })
  })

  it('prefers the newest retained SQLite export when no database or legacy file is present', async () => {
    const root = makeRoot()
    writeJson(join(root, 'orca-profile-index.json'), { activeProfileId: 'local-default' })
    const profileDir = join(root, 'profiles', 'local-default')
    writeJson(join(profileDir, 'profile-state.db.sqlite-export.2.json'), {
      settings: { theme: 'dark' }
    })
    writeJson(join(profileDir, 'profile-state.db.sqlite-export.10.json'), {
      settings: { theme: 'light' }
    })

    const snapshot = await readOrcaConfigSnapshot(root)

    expect(snapshot.kind).toBe('json')
    expect(snapshot.settings).toEqual({ theme: 'light' })
  })

  it('fails closed when the chosen folder holds only credential files', async () => {
    const root = makeRoot()
    writeJson(join(root, 'profiles', 'local-default', 'account-session.json.enc'), { token: 'x' })
    writeJson(join(root, 'orca-e2ee-keypair.json'), { privateKey: 'x' })

    await expect(readOrcaConfigSnapshot(root)).rejects.toThrow(OrcaConfigSourceError)
  })

  it('rejects a non-JSON file', async () => {
    const root = makeRoot()
    const file = join(root, 'profile-state.db')
    writeFileSync(file, 'not json', 'utf8')

    await expect(readOrcaConfigSnapshot(file)).rejects.toThrow(OrcaConfigSourceError)
  })
})

describe('defaultOrcaDataDirectory', () => {
  it('resolves the platform Orca data directory', () => {
    expect(defaultOrcaDataDirectory('linux', '/home/me', {})).toBe('/home/me/.config/orca')
    expect(defaultOrcaDataDirectory('linux', '/home/me', { XDG_CONFIG_HOME: '/xdg' })).toBe(
      '/xdg/orca'
    )
    expect(defaultOrcaDataDirectory('darwin', '/Users/me', {})).toBe(
      '/Users/me/Library/Application Support/orca'
    )
    expect(defaultOrcaDataDirectory('win32', 'C:\\Users\\me', { APPDATA: 'C:\\AppData' })).toBe(
      join('C:\\AppData', 'orca')
    )
  })
})
