import {
  getDefaultWorkspaceCleanupRules,
  withEveryRuleOff
} from '../../shared/workspace-cleanup/workspace-cleanup-policy'
import { rewritePathsDeep, type PathRewrite } from './orca-path-rewrite'

type JsonObject = Record<string, unknown>

/**
 * What is carried over. Open terminals, running work, remote leases, phone selections and usage
 * counters stay behind: they describe processes that belong to Orca.
 */
const CARRIED_DOMAINS = [
  'schemaVersion',
  'settings',
  'ui',
  'onboarding',
  'bots',
  'botsPermissionDefaultMigrated',
  'automations',
  'projects',
  'projectGroups',
  'projectHostSetups',
  'repos',
  'folderWorkspaces',
  'sparsePresetsByRepo',
  'worktreeMeta',
  'worktreeMetaByIdentity',
  'worktreeIdentityAliases',
  'worktreeLineageById',
  'workspaceLineageByChildKey',
  'retiredWorktreeNamesByRepo',
  'retiredWorktreeNamesByNamespace',
  'sshTargets',
  'sshTargetGenerationCounter',
  'deletedSshConfigAliases'
] as const

/** These point at sign-in files inside Orca's own folder. */
const ORCA_ACCOUNT_SETTINGS = [
  'claudeManagedAccounts',
  'codexManagedAccounts',
  'activeClaudeManagedAccountId',
  'activeCodexManagedAccountId',
  'activeCodexManagedAccountIdsByRuntime',
  'accountCooldowns',
  'accountFallbackCooldowns',
  'pausedAccounts',
  'providerAccountOrder'
] as const

export type ImportedProfileCounts = {
  bots: number
  botsPausedByImport: number
  automations: number
  automationsTurnedOffByImport: number
  projects: number
}

function objects(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is JsonObject => typeof entry === 'object' && entry !== null)
    : []
}

function importedSettings(value: unknown, workspaceDir: string): JsonObject {
  const settings: JsonObject = { ...(value as JsonObject | undefined) }
  for (const key of ORCA_ACCOUNT_SETTINGS) {
    delete settings[key]
  }
  const history = Array.isArray(settings.workspaceDirHistory) ? settings.workspaceDirHistory : []
  if (typeof settings.workspaceDir === 'string' && settings.workspaceDir !== workspaceDir) {
    // Existing worktrees stay listed; new ones go to EpsilonKit's own folder.
    settings.workspaceDirHistory = [
      ...history,
      { path: settings.workspaceDir, nestWorkspaces: settings.nestWorkspaces !== false }
    ]
  }
  settings.workspaceDir = workspaceDir
  // Orca still uses these worktrees, and an absent policy would clean up finished bot workspaces.
  settings.workspaceCleanupPolicy = withEveryRuleOff(getDefaultWorkspaceCleanupRules())
  // Both apps would otherwise continue the same chat when a usage limit ends.
  settings.nativeChatAutoContinueAfterUsageLimit = false
  return settings
}

/** Everything arrives stopped, so no bot or automation runs in Orca and EpsilonKit at once. */
export function toImportedProfileState(
  orcaState: JsonObject,
  options: { rewrite: PathRewrite; workspaceDir: string }
): { state: JsonObject; counts: ImportedProfileCounts } {
  const carried = Object.fromEntries(
    CARRIED_DOMAINS.filter((domain) => orcaState[domain] !== undefined).map((domain) => [
      domain,
      rewritePathsDeep(orcaState[domain], options.rewrite)
    ])
  )
  const bots = objects(carried.bots)
  const automations = objects(carried.automations)
  const repos = objects(carried.repos)
  return {
    state: {
      ...carried,
      settings: importedSettings(carried.settings, options.workspaceDir),
      bots: bots.map((bot) => ({ ...bot, paused: true })),
      automations: automations.map((automation) => ({ ...automation, enabled: false })),
      // A project's own cleanup rules would override the ones turned off above.
      repos: repos.map(({ workspaceCleanupPolicy: _policy, ...repo }) => repo)
    },
    counts: {
      bots: bots.length,
      botsPausedByImport: bots.filter((bot) => bot.paused !== true).length,
      automations: automations.length,
      automationsTurnedOffByImport: automations.filter((entry) => entry.enabled === true).length,
      projects: objects(carried.projects).length
    }
  }
}
