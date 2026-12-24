import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openJournalDomainDatabase } from '../native-chat/agent-session-journal/database/journal-domain-database'
import { getOrcaProfileStateDatabaseFile } from '../orca-profiles/profile-storage-paths'
import {
  openProfileStateDatabaseReadOnly,
  openWritableProfileStateDatabase
} from '../persistence/profile-state/database/profile-state-database'
import {
  importProfileStateJson,
  readProfileStateParsedSnapshot
} from '../persistence/profile-state/documents/profile-state-documents'
import Database from '../sqlite/sync-database'
import { ORCA_FIRST_START_REPORT_FILE, setUpFromOrcaOnFirstStart } from './orca-first-start'
import {
  defaultOrcaSetupLocation,
  findOrcaSetup,
  type OrcaSetupSource
} from './orca-setup-location'

const PROFILE_ID = 'local-profile'

let root: string
let source: OrcaSetupSource
let target: { userData: string; home: string }
let openDatabases: { close(): void }[]

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-first-start-'))
  const orca = { userData: join(root, 'orca'), home: join(root, '.orca') }
  source = { ...orca, recordedAs: orca }
  target = { userData: join(root, 'epsilonkit'), home: join(root, '.epsilonkit') }
  openDatabases = []
  writeOrcaSetup()
})

afterEach(() => {
  openDatabases.forEach((db) => db.close())
  rmSync(root, { recursive: true, force: true })
})

function chatRecord(id: string, live: boolean): Record<string, unknown> {
  return {
    schemaVersion: 1,
    sessionId: id,
    launchDirectory: join(source.home, 'bots', 'helper'),
    lastRunPlacement: { kind: 'relay', relayId: 'orca-daemon' },
    lease: {
      sessionId: id,
      runtimeFence: 4,
      ownerProcess: live ? { hostId: 'local', pid: process.pid, spawnToken: 'orca' } : null,
      reservedSpawnToken: live ? 'orca' : null,
      claimStatus: live ? 'live' : 'released',
      unreconciled: false,
      deathEvidence: live ? null : { kind: 'exit-observed', ownerFence: 3, resumeByMail: true }
    }
  }
}

function writeOrcaSetup(): void {
  mkdirSync(join(source.home, 'bots', 'helper'), { recursive: true })
  writeFileSync(join(source.home, 'bots', 'helper', 'SOUL.md'), 'soul')
  writeFileSync(join(source.home, 'slack-token.enc'), 'secret')
  mkdirSync(join(source.home, 'bots', 'helper', 'skills'))
  symlinkSync(
    join(source.home, 'bots', 'helper', 'skills'),
    join(source.home, 'bots', 'helper', 'linked-skills')
  )
  const attachments = join(source.userData, 'agent-session-attachments', 'upload')
  mkdirSync(attachments, { recursive: true })
  writeFileSync(join(attachments, 'image.png'), 'image')
  writeFileSync(
    join(source.userData, 'orca-profile-index.json'),
    JSON.stringify({
      schemaVersion: 1,
      activeProfileId: PROFILE_ID,
      profiles: [{ id: PROFILE_ID, name: 'Me', kind: 'cloud-linked', cloud: { userId: 'user' } }]
    })
  )

  // Both databases stay open, as they are while Orca runs next to EpsilonKit.
  const profile = openWritableProfileStateDatabase(
    getOrcaProfileStateDatabaseFile(PROFILE_ID, source.userData),
    PROFILE_ID
  )
  openDatabases.push(profile.db)
  importProfileStateJson(
    profile.db,
    JSON.stringify({
      settings: {
        theme: 'dark',
        workspaceDir: '/work/orca',
        nestWorkspaces: true,
        claudeManagedAccounts: [{ id: 'account' }],
        nativeChatAutoContinueAfterUsageLimit: true
      },
      bots: [
        { id: 'one', paused: false, folder: join(source.home, 'bots', 'helper') },
        { id: 'two', paused: true, folder: '/elsewhere' }
      ],
      automations: [
        { id: 'on', enabled: true },
        { id: 'off', enabled: false }
      ],
      projects: [{ id: 'project' }],
      repos: [{ id: 'repo', path: '/repo', workspaceCleanupPolicy: { mode: 'custom' } }],
      workspaceSession: { terminals: ['running in Orca'] }
    })
  )

  const chats = openJournalDomainDatabase(join(source.userData, 'agent-session-domain.db')).db
  openDatabases.push(chats)
  const insert = chats.prepare(
    'INSERT INTO agent_session_records (session_id, record_json) VALUES (?, ?)'
  )
  insert.run('live', JSON.stringify(chatRecord('live', true)))
  insert.run('ended', JSON.stringify(chatRecord('ended', false)))
  chats
    .prepare(
      `INSERT INTO journal_queue_cards
       (session_id, epoch, message_id, revision, state, position, payload_json)
       VALUES ('live', 'epoch', 'message', 1, 'waiting', 1, '{}')`
    )
    .run()
}

function orcaFiles(folder = root): Record<string, string> {
  return Object.fromEntries(
    [source.userData, source.home].flatMap((start) =>
      readdirSync(start, { recursive: true, encoding: 'utf8' })
        .map((name) => join(start, name))
        .filter((path) => statSync(path).isFile())
        .map((path) => [
          path.slice(folder.length),
          `${statSync(path).mtimeMs}:${readFileSync(path).toString('base64')}`
        ])
    )
  )
}

function setUp(): ReturnType<typeof setUpFromOrcaOnFirstStart> {
  return setUpFromOrcaOnFirstStart({ source, target, workspaceDir: '/work/epsilonkit' })
}

function importedState(): Record<string, unknown> {
  const { db } = openProfileStateDatabaseReadOnly(
    getOrcaProfileStateDatabaseFile(PROFILE_ID, target.userData),
    PROFILE_ID
  )
  try {
    return readProfileStateParsedSnapshot(db).state
  } finally {
    db.close()
  }
}

describe('first start with an Orca setup on the computer', () => {
  it('copies the setup while Orca runs and leaves every Orca file unchanged', () => {
    const before = orcaFiles()
    const result = setUp()
    expect(result).toMatchObject({
      state: 'copied',
      report: { bots: 2, botsPausedByImport: 1, automations: 2, chats: 2, botHomes: 1 }
    })
    expect(orcaFiles()).toEqual(before)
    expect(readFileSync(join(target.home, 'bots', 'helper', 'SOUL.md'), 'utf8')).toBe('soul')
    expect(readlinkSync(join(target.home, 'bots', 'helper', 'linked-skills'))).toBe(
      join(target.home, 'bots', 'helper', 'skills')
    )
    expect(existsSync(join(target.userData, 'orca-first-start-staging'))).toBe(false)
  })

  it('stops every bot and automation so nothing runs in both apps', () => {
    setUp()
    const state = importedState()
    expect(state.bots).toEqual([
      { id: 'one', paused: true, folder: join(target.home, 'bots', 'helper') },
      { id: 'two', paused: true, folder: '/elsewhere' }
    ])
    expect(state.automations).toEqual([
      { id: 'on', enabled: false },
      { id: 'off', enabled: false }
    ])
  })

  it('keeps sign-ins, open terminals and cleanup of shared worktrees with Orca', () => {
    setUp()
    const state = importedState()
    expect(state.settings).toMatchObject({
      theme: 'dark',
      workspaceDir: '/work/epsilonkit',
      workspaceDirHistory: [{ path: '/work/orca', nestWorkspaces: true }],
      nativeChatAutoContinueAfterUsageLimit: false,
      workspaceCleanupPolicy: { botWorkspaces: { enabled: false } }
    })
    expect(state.settings).not.toHaveProperty('claudeManagedAccounts')
    expect(state.repos).toEqual([{ id: 'repo', path: '/repo' }])
    expect(state).not.toHaveProperty('workspaceSession')
    expect(existsSync(join(target.home, 'slack-token.enc'))).toBe(false)
    const index = JSON.parse(
      readFileSync(join(target.userData, 'orca-profile-index.json'), 'utf8')
    ) as unknown
    expect(index).toMatchObject({ profiles: [{ id: PROFILE_ID, kind: 'local' }] })
    expect(JSON.stringify(index)).not.toContain('cloud')
  })

  it('releases chats that Orca is running and does not send their waiting messages', () => {
    setUp()
    const db = new Database(join(target.userData, 'agent-session-domain.db'), { readonly: true })
    try {
      const records = (
        db.prepare('SELECT record_json FROM agent_session_records').all() as {
          record_json: string
        }[]
      ).map((row) => JSON.parse(row.record_json) as Record<string, unknown>)
      expect(records).toHaveLength(2)
      for (const record of records) {
        expect(record).toMatchObject({
          launchDirectory: join(target.home, 'bots', 'helper'),
          lease: { claimStatus: 'released', ownerProcess: null, reservedSpawnToken: null }
        })
        expect(record).not.toHaveProperty('lastRunPlacement')
        expect(JSON.stringify(record)).not.toContain('resumeByMail')
      }
      expect(db.prepare('SELECT state FROM journal_queue_cards').all()).toEqual([
        { state: 'returned' }
      ])
    } finally {
      db.close()
    }
  })

  it('runs only once', () => {
    setUp()
    const report = readFileSync(join(target.userData, ORCA_FIRST_START_REPORT_FILE), 'utf8')
    expect(setUp()).toEqual({ state: 'not-needed' })
    expect(readFileSync(join(target.userData, ORCA_FIRST_START_REPORT_FILE), 'utf8')).toBe(report)
  })

  it('leaves no half setup after a failure and succeeds on the next start', () => {
    const chats = join(source.userData, 'agent-session-domain.db')
    const good = readFileSync(chats)
    openDatabases.pop()?.close()
    const closed = readFileSync(chats)
    writeFileSync(chats, 'not a database, but long enough to look like one'.repeat(40))
    expect(setUp().state).toBe('failed')
    expect(existsSync(join(target.userData, 'orca-profile-index.json'))).toBe(false)
    expect(readdirSync(target.userData)).toEqual([])
    writeFileSync(chats, closed.length > 0 ? closed : good)
    expect(setUp().state).toBe('copied')
  })
})

describe('finding the Orca setup', () => {
  const base = { homeDir: '/Users/me', platform: 'darwin' as const, env: {} }

  it('uses the standard folders of each system', () => {
    expect(defaultOrcaSetupLocation(base)).toEqual({
      userData: join('/Users/me', 'Library', 'Application Support', 'orca'),
      home: join('/Users/me', '.orca')
    })
    expect(defaultOrcaSetupLocation({ ...base, platform: 'linux' }).userData).toBe(
      join('/Users/me', '.config', 'orca')
    )
  })

  it('finds nothing without Orca, when turned off, or when it is the same folder', () => {
    const env = { XDG_CONFIG_HOME: root }
    const find = (
      extra: NodeJS.ProcessEnv,
      targetUserData = target.userData
    ): ReturnType<typeof findOrcaSetup> =>
      findOrcaSetup({ homeDir: root, platform: 'linux', env: { ...env, ...extra }, targetUserData })
    expect(find({})).toMatchObject({ userData: source.userData })
    expect(find({ EPSILONKIT_ORCA_SETUP: 'off' })).toBeNull()
    expect(find({}, source.userData)).toBeNull()
    expect(find({ XDG_CONFIG_HOME: join(root, 'none') })).toBeNull()
  })
})
