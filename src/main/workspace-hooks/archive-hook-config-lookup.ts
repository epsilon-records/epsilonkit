import type { Stats } from 'node:fs'
import { stat } from 'node:fs/promises'
import { readNodeFileWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { resolveHookCommandSourcePolicy } from '../../shared/workspace-setup/hooks/hook-command-source-policy'
import type { WorkspaceHookOwner } from '../../shared/workspace-setup/hooks/workspace-hook-owner'
import { parseEpsilonKitYaml } from '../../shared/workspace-setup/epsilonkit-yaml'
import { MAX_ORCA_YAML_BYTES } from '../../shared/workspace-setup/epsilonkit-yaml-file-limit'
import type { EpsilonKitHooks } from '../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import { getEffectiveHooksFromConfig } from './effective-hook-config'
import { epsilonkitYamlPath } from './epsilonkit-yaml-path'

const MAX_CACHED_ORCA_YAML_ENTRIES = 128

const cachedEpsilonKitYamlHooks = new Map<
  string,
  { fingerprint: string; hooks: EpsilonKitHooks | null }
>()
const inFlightEpsilonKitYamlLoads = new Map<string, Promise<EpsilonKitHooks | null>>()

const statFingerprint = (s: Stats): string => `${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`

function rememberEpsilonKitYamlHooks(
  path: string,
  fingerprint: string,
  hooks: EpsilonKitHooks | null
): void {
  cachedEpsilonKitYamlHooks.delete(path)
  cachedEpsilonKitYamlHooks.set(path, { fingerprint, hooks })
  if (cachedEpsilonKitYamlHooks.size > MAX_CACHED_ORCA_YAML_ENTRIES) {
    const oldest = cachedEpsilonKitYamlHooks.keys().next().value
    if (oldest !== undefined) {
      cachedEpsilonKitYamlHooks.delete(oldest)
    }
  }
}

export async function loadHooksAsync(repoPath: string): Promise<EpsilonKitHooks | null> {
  const yamlPath = epsilonkitYamlPath(repoPath)
  let fileStats: Stats
  try {
    fileStats = await stat(yamlPath)
  } catch {
    cachedEpsilonKitYamlHooks.delete(yamlPath)
    return null
  }
  if (!fileStats.isFile() || fileStats.size > MAX_ORCA_YAML_BYTES) {
    cachedEpsilonKitYamlHooks.delete(yamlPath)
    return null
  }
  const fingerprint = statFingerprint(fileStats)
  const cached = cachedEpsilonKitYamlHooks.get(yamlPath)
  if (cached?.fingerprint === fingerprint) {
    rememberEpsilonKitYamlHooks(yamlPath, cached.fingerprint, cached.hooks)
    return cached.hooks
  }
  // Key pending loads by path + stat fingerprint so edits during an in-flight read never serve stale hooks.
  const loadKey = `${yamlPath}\0${fingerprint}`
  const pending = inFlightEpsilonKitYamlLoads.get(loadKey)
  if (pending) {
    return pending
  }
  const load = readNodeFileWithinLimit(yamlPath, MAX_ORCA_YAML_BYTES, { regularFileOnly: true })
    .then(({ buffer, stats: readStats }) => {
      const hooks = parseEpsilonKitYaml(buffer.toString('utf-8'))
      rememberEpsilonKitYamlHooks(yamlPath, statFingerprint(readStats), hooks)
      return hooks
    })
    .catch(() => {
      cachedEpsilonKitYamlHooks.delete(yamlPath)
      return null
    })
    .finally(() => {
      if (inFlightEpsilonKitYamlLoads.get(loadKey) === load) {
        inFlightEpsilonKitYamlLoads.delete(loadKey)
      }
    })
  inFlightEpsilonKitYamlLoads.set(loadKey, load)
  return load
}

export async function hasEffectiveArchiveScriptAsync(
  repo: WorkspaceHookOwner,
  worktreePath?: string,
  options: { canReadFilesystem?: () => Promise<boolean> } = {}
): Promise<boolean> {
  const localArchive = repo.hookSettings?.scripts.archive?.trim()
  const policy = resolveHookCommandSourcePolicy(repo.hookSettings?.commandSourcePolicy, {
    hasLocalScript: Boolean(localArchive)
  })
  if (policy === 'local-only') {
    return Boolean(localArchive)
  }
  if (policy === 'run-both' && localArchive) {
    return true
  }
  if (options.canReadFilesystem && !(await options.canReadFilesystem())) {
    return false
  }
  const yamlHooks = await loadHooksAsync(worktreePath ?? repo.path)
  return Boolean(getEffectiveHooksFromConfig(repo, yamlHooks)?.scripts.archive)
}
