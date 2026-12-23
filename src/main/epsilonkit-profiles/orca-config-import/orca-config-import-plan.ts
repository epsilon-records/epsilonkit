import { structuralValuesEqualIgnoringUndefined } from '../../../shared/collections/structural-value-equality'
import type { PersistedUIState } from '../../../shared/epsilonkit-profiles/persisted-ui-state-types'
import type {
  OrcaConfigImportMode,
  OrcaConfigImportPlan,
  OrcaConfigImportSummary
} from '../../../shared/epsilonkit-profiles/orca-config-import-types'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import {
  IMPORTABLE_SETTING_KEYS,
  IMPORTABLE_UI_KEYS,
  isSecretLikeKey
} from './orca-config-import-allow-list'

/** Plain record test that keeps the merge walk away from class instances, maps and sets. */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** A record's stable identity for array union: whatever `id` says, else the value itself. */
function arrayItemKey(item: unknown): unknown {
  if (isPlainRecord(item) && typeof item.id === 'string') {
    return `id:${item.id}`
  }
  return undefined
}

function sameArrayItem(left: unknown, right: unknown): boolean {
  const leftKey = arrayItemKey(left)
  const rightKey = arrayItemKey(right)
  if (leftKey !== undefined && rightKey !== undefined) {
    return leftKey === rightKey
  }
  return structuralValuesEqualIgnoringUndefined(left, right)
}

/** Union by stable identity; an item already present in the target wins and is never duplicated. */
function mergeArray(current: unknown[], imported: unknown[]): unknown[] | undefined {
  const added = imported.filter(
    (item) => !current.some((existing) => sameArrayItem(existing, item))
  )
  return added.length > 0 ? [...current, ...added] : undefined
}

/** Deep merge that keeps the target on every leaf conflict; returns undefined when nothing changes. */
function mergeRecord(
  current: Record<string, unknown>,
  imported: Record<string, unknown>
): Record<string, unknown> | undefined {
  let changed = false
  const result: Record<string, unknown> = { ...current }
  for (const [key, importedValue] of Object.entries(imported)) {
    if (importedValue === undefined) {
      continue
    }
    const currentValue = result[key]
    if (currentValue === undefined) {
      result[key] = importedValue
      changed = true
      continue
    }
    if (Array.isArray(currentValue) && Array.isArray(importedValue)) {
      const merged = mergeArray(currentValue, importedValue)
      if (merged !== undefined) {
        result[key] = merged
        changed = true
      }
      continue
    }
    if (isPlainRecord(currentValue) && isPlainRecord(importedValue)) {
      const merged = mergeRecord(currentValue, importedValue)
      if (merged !== undefined) {
        result[key] = merged
        changed = true
      }
    }
  }
  return changed ? result : undefined
}

/** What merge adds for a key the target already set: union/merge, or nothing when the target wins. */
function mergeValue(current: unknown, imported: unknown): unknown {
  if (Array.isArray(current) && Array.isArray(imported)) {
    return mergeArray(current, imported)
  }
  if (isPlainRecord(current) && isPlainRecord(imported)) {
    return mergeRecord(current, imported)
  }
  return undefined
}

export type OrcaConfigImportFieldClassification = 'importable' | 'secret' | 'unsupported'

/**
 * A key imports only when the running build knows it (it is a default key) and it is on the import
 * allow-list. Everything else is either a named secret or unsupported, for the preview to explain.
 */
export function classifyOrcaConfigImportKey(
  key: string,
  allowList: ReadonlySet<string>,
  knownDefaults: Record<string, unknown>
): OrcaConfigImportFieldClassification {
  if (!Object.hasOwn(knownDefaults, key)) {
    return isSecretLikeKey(key) ? 'secret' : 'unsupported'
  }
  if (allowList.has(key)) {
    return 'importable'
  }
  return isSecretLikeKey(key) ? 'secret' : 'unsupported'
}

function buildOnePlan<T extends object>(args: {
  mode: 'merge' | 'overwrite'
  imported: Record<string, unknown>
  current: Record<string, unknown>
  defaults: Record<string, unknown>
  allowList: ReadonlySet<string>
}): { values: Partial<T>; summary: OrcaConfigImportSummary } {
  const { mode, imported, current, defaults, allowList } = args
  const values: Partial<T> = {}
  const summary: OrcaConfigImportSummary = {
    settingsChanged: [],
    uiChanged: [],
    conflicts: [],
    skippedSecrets: [],
    skippedUnsupported: []
  }
  for (const [key, importedValue] of Object.entries(imported)) {
    if (importedValue === undefined) {
      continue
    }
    const classification = classifyOrcaConfigImportKey(key, allowList, defaults)
    if (classification === 'secret') {
      summary.skippedSecrets.push(key)
      continue
    }
    if (classification === 'unsupported') {
      summary.skippedUnsupported.push(key)
      continue
    }
    const currentValue = current[key]
    const defaultValue = defaults[key]
    const targetChose =
      currentValue !== undefined &&
      !structuralValuesEqualIgnoringUndefined(currentValue, defaultValue)
    const differs = !structuralValuesEqualIgnoringUndefined(currentValue, importedValue)
    if (targetChose && differs) {
      summary.conflicts.push(key)
    }
    if (mode === 'overwrite') {
      Object.assign(values, { [key]: importedValue })
      continue
    }
    if (!targetChose) {
      Object.assign(values, { [key]: importedValue })
      continue
    }
    const merged = mergeValue(currentValue, importedValue)
    if (merged !== undefined) {
      Object.assign(values, { [key]: merged })
    }
  }
  return { values, summary }
}

function buildPlanFor(
  mode: 'merge' | 'overwrite',
  importedSettings: Record<string, unknown>,
  importedUi: Record<string, unknown>,
  currentSettings: Record<string, unknown>,
  currentUi: Record<string, unknown>,
  defaultSettings: Record<string, unknown>,
  defaultUi: Record<string, unknown>
): OrcaConfigImportPlan {
  const settings = buildOnePlan<GlobalSettings>({
    mode,
    imported: importedSettings,
    current: currentSettings,
    defaults: defaultSettings,
    allowList: IMPORTABLE_SETTING_KEYS
  })
  const ui = buildOnePlan<PersistedUIState>({
    mode,
    imported: importedUi,
    current: currentUi,
    defaults: defaultUi,
    allowList: IMPORTABLE_UI_KEYS
  })
  return {
    settings: settings.values,
    ui: ui.values,
    summary: {
      settingsChanged: Object.keys(settings.values),
      uiChanged: Object.keys(ui.values),
      conflicts: [...settings.summary.conflicts, ...ui.summary.conflicts],
      skippedSecrets: [...settings.summary.skippedSecrets, ...ui.summary.skippedSecrets],
      skippedUnsupported: [...settings.summary.skippedUnsupported, ...ui.summary.skippedUnsupported]
    }
  }
}

export type OrcaConfigImportPlans = Record<OrcaConfigImportMode, OrcaConfigImportPlan>

/**
 * Resolve both modes from one read of the source and the target's live values.
 *
 * Merge: an imported key lands only where the target is at its default or unset; a value the target
 * already chose wins, except arrays union by id and plain records deep-merge with target leaves kept.
 * Overwrite: every importable key replaces the target value, arrays and records included.
 */
export function buildOrcaConfigImportPlans(args: {
  importedSettings: Record<string, unknown>
  importedUi: Record<string, unknown>
  currentSettings: Record<string, unknown>
  currentUi: Record<string, unknown>
  defaultSettings: Record<string, unknown>
  defaultUi: Record<string, unknown>
}): OrcaConfigImportPlans {
  const { importedSettings, importedUi, currentSettings, currentUi, defaultSettings, defaultUi } =
    args
  return {
    merge: buildPlanFor(
      'merge',
      importedSettings,
      importedUi,
      currentSettings,
      currentUi,
      defaultSettings,
      defaultUi
    ),
    overwrite: buildPlanFor(
      'overwrite',
      importedSettings,
      importedUi,
      currentSettings,
      currentUi,
      defaultSettings,
      defaultUi
    )
  }
}
