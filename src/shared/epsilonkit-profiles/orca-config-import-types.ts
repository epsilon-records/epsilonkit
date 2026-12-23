import type { GlobalSettings } from '../settings/global-settings-types'
import type { PersistedUIState } from './persisted-ui-state-types'

/** How imported configuration lands in the active EpsilonKit profile. */
export type OrcaConfigImportMode =
  /** Add what is missing; an existing EpsilonKit choice for a conflicting value wins. */
  | 'merge'
  /** Replace every imported setting; clearly destructive and confirmed before it runs. */
  | 'overwrite'

/** IPC callers may only name a source kind; the main process owns every path. */
export type OrcaConfigImportSource = { kind: 'chooseDirectory' }

/** One mode's resolved write set plus the plain-language counts shown before applying. */
export type OrcaConfigImportPlan = {
  settings: Partial<GlobalSettings>
  ui: Partial<PersistedUIState>
  summary: OrcaConfigImportSummary
}

export type OrcaConfigImportSummary = {
  settingsChanged: string[]
  uiChanged: string[]
  /** Both sides set a value and they differ; in merge the EpsilonKit side is kept. */
  conflicts: string[]
  /** Source keys skipped because their names mark credentials or machine secrets. */
  skippedSecrets: string[]
  /** Source keys in no importable shape (paths, commands, hosts, unknown settings). */
  skippedUnsupported: string[]
}

export type OrcaConfigImportPreview = {
  found: boolean
  /** The user dismissed the native folder picker; nothing was read. */
  canceled?: boolean
  /** Basename of the chosen Orca folder, never a secret value. */
  sourceLabel?: string
  /** Which Orca storage the settings and UI came from, for the panel's explanation. */
  sourceKind?: 'sqlite' | 'json' | 'legacy-json'
  plans?: Record<OrcaConfigImportMode, OrcaConfigImportPlan>
  error?: string
}
