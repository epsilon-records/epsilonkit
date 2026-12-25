/** Orca's Claude status hooks as a plugin folder, for a Claude whose config folder Orca never hooked. */
export const CLAUDE_HOOK_PLUGIN_DIR_ENV = 'ORCA_CLAUDE_HOOK_PLUGIN_DIR'

export const CLAUDE_HOOK_PLUGIN_NAME = 'epsilonkit-status-hooks'

// Base64 of the fixed `$ProgressPreference='SilentlyContinue'; ` lead every Orca -EncodedCommand hook starts with.
const ORCA_ENCODED_HOOK_LEAD =
  'JABQAHIAbwBnAHIAZQBzAHMAUAByAGUAZgBlAHIAZQBuAGMAZQA9ACcAUwBpAGwAZQBuAHQAbAB5AEMAbwBuAHQAaQBuAHUAZQAnADsA'

/** Matches only EpsilonKit's own hook commands in a settings file. The encoded lead also matches Orca's encoded PowerShell form, because grep cannot decode it. */
export const CLAUDE_MANAGED_HOOK_COMMAND_PATTERN = String.raw`\.epsilonkit.{1,2}agent-hooks|-EncodedCommand ${ORCA_ENCODED_HOOK_LEAD}`
