import { describe, expect, it } from 'vitest'
import { buildOrcaConfigImportPlans } from './orca-config-import-plan'

const defaultSettings = {
  theme: 'system',
  terminalFontSize: 14,
  defaultTuiAgent: null as string | null,
  workspaceDir: '/home/me/epsilonkit/workspaces',
  opencodeSessionCookie: '',
  notifications: { enabled: true }
}

const defaultUi = {
  groupBy: 'repo',
  activityBarOrder: ['a'],
  workspaceStatuses: [{ id: 'todo', label: 'Todo' }],
  statusBarUsageFormat: { showPercent: true, compact: false },
  lastActiveRepoId: null as string | null
}

const currentSettings = {
  ...defaultSettings,
  theme: 'dark',
  defaultTuiAgent: 'codex'
}

const currentUi = {
  ...defaultUi,
  groupBy: 'none',
  workspaceStatuses: [{ id: 'todo', label: 'To Do' }],
  statusBarUsageFormat: { showPercent: false, compact: false },
  lastActiveRepoId: 'repo-1'
}

function build() {
  return buildOrcaConfigImportPlans({
    importedSettings: {
      theme: 'light',
      terminalFontSize: 18,
      defaultTuiAgent: 'claude',
      workspaceDir: '/someone-elses/workspaces',
      opencodeSessionCookie: 'do-not-import',
      notifications: { enabled: false },
      unknownSetting: true
    },
    importedUi: {
      groupBy: 'repo',
      activityBarOrder: ['a', 'b'],
      workspaceStatuses: [
        { id: 'todo', label: 'Todo' },
        { id: 'doing', label: 'Doing' }
      ],
      statusBarUsageFormat: { showPercent: true, compact: true, extra: 1 },
      lastActiveRepoId: 'repo-2'
    },
    currentSettings,
    currentUi,
    defaultSettings,
    defaultUi
  })
}

describe('buildOrcaConfigImportPlans merge', () => {
  it('adds settings the target left at its default and keeps values the target chose', () => {
    const { merge } = build()

    expect(merge.settings).toEqual({ terminalFontSize: 18 })
    expect(merge.summary.settingsChanged).toEqual(['terminalFontSize'])
    // The target's own dark theme and chosen agent are conflicts, not overrides.
    expect(merge.summary.conflicts).toEqual(
      expect.arrayContaining(['theme', 'defaultTuiAgent', 'groupBy'])
    )
  })

  it('unions arrays by id and keeps the target entry on a shared id', () => {
    const { merge } = build()

    expect(merge.ui.workspaceStatuses).toEqual([
      { id: 'todo', label: 'To Do' },
      { id: 'doing', label: 'Doing' }
    ])
    // A default array takes the imported value whole.
    expect(merge.ui.activityBarOrder).toEqual(['a', 'b'])
  })

  it('deep-merges records and keeps the target on leaf conflicts', () => {
    const { merge } = build()

    expect(merge.ui.statusBarUsageFormat).toEqual({
      showPercent: false,
      compact: false,
      extra: 1
    })
  })

  it('reports secret and unsupported source keys without writing them', () => {
    const { merge } = build()

    expect(merge.summary.skippedSecrets).toEqual(['opencodeSessionCookie'])
    expect(merge.summary.skippedUnsupported).toEqual([
      'workspaceDir',
      'notifications',
      'unknownSetting',
      'lastActiveRepoId'
    ])
    expect(Object.keys(merge.settings)).not.toContain('opencodeSessionCookie')
    expect(Object.keys(merge.settings)).not.toContain('workspaceDir')
    expect(Object.keys(merge.ui)).not.toContain('lastActiveRepoId')
  })

  it('keeps a chosen UI value out of merge but records the conflict', () => {
    const { merge } = build()

    expect(merge.ui.groupBy).toBeUndefined()
    expect(merge.summary.conflicts).toContain('groupBy')
  })
})

describe('buildOrcaConfigImportPlans overwrite', () => {
  it('replaces every importable value, arrays and records included', () => {
    const { overwrite } = build()

    expect(overwrite.settings).toEqual({
      theme: 'light',
      terminalFontSize: 18,
      defaultTuiAgent: 'claude'
    })
    expect(overwrite.ui).toEqual({
      groupBy: 'repo',
      activityBarOrder: ['a', 'b'],
      workspaceStatuses: [
        { id: 'todo', label: 'Todo' },
        { id: 'doing', label: 'Doing' }
      ],
      statusBarUsageFormat: { showPercent: true, compact: true, extra: 1 }
    })
  })

  it('still skips secrets and unsupported keys under overwrite', () => {
    const { overwrite } = build()

    expect(overwrite.summary.skippedSecrets).toEqual(['opencodeSessionCookie'])
    expect(overwrite.summary.skippedUnsupported).toContain('workspaceDir')
    expect(overwrite.settings).not.toHaveProperty('opencodeSessionCookie')
    expect(overwrite.settings).not.toHaveProperty('workspaceDir')
  })
})
