/** How this copy of EpsilonKit was installed; decides the last step the user takes to delete the app. */
export type EpsilonKitUninstallInstallKind =
  | 'mac-app'
  | 'mac-homebrew'
  | 'windows-installer'
  | 'linux-appimage'
  | 'linux-package'
  | 'unknown'

/** One part of the cleanup, run in this order. */
export type EpsilonKitUninstallStep =
  | 'agent-hooks'
  | 'cli-command'
  | 'background-service'
  | 'hook-scripts'
  | 'ssh-hosts'
  | 'terminal-daemon'

export const ORCA_UNINSTALL_STEPS: readonly EpsilonKitUninstallStep[] = [
  'agent-hooks',
  'cli-command',
  'background-service',
  'hook-scripts',
  'ssh-hosts',
  // Last, so no other step depends on it; it ends the user's open terminals.
  'terminal-daemon'
]

/**
 * `kept-shared`: another EpsilonKit build still uses it, so it stays.
 * `needs-user`: EpsilonKit can't do it from here (an offline SSH host); the entry names what to run.
 */
export type EpsilonKitUninstallEntryState =
  | 'present'
  | 'removed'
  | 'kept-shared'
  | 'needs-user'
  | 'error'

/** A file EpsilonKit changes; `epsilonkitData` is set when it sits in EpsilonKit's own data folder. */
export type EpsilonKitUninstallPath = {
  /** The full path, with the home folder shown as `~`. */
  path: string
  /** `relative` is the part after the account home or the data folder. */
  epsilonkitData: { kind: 'codex-account' | 'app-data'; relative: string } | null
}

export type EpsilonKitUninstallAgentEntry = {
  agent: string
  /** Every file EpsilonKit changes or deletes for this agent. */
  paths: EpsilonKitUninstallPath[]
  state: EpsilonKitUninstallEntryState
  /** One short line, e.g. "Permission denied". */
  detail: string | null
}

export type EpsilonKitUninstallHostEntry = {
  hostId: string
  label: string
  connected: boolean
  state: EpsilonKitUninstallEntryState
  detail: string | null
}

export type EpsilonKitUninstallSimpleEntry = {
  /** What the row shows on the right: a path, a command name, or a service label. */
  location: string
  state: EpsilonKitUninstallEntryState
  detail: string | null
  /** Internal, not rendered: the directory the background service units were found in when planned. */
  unitDirectory?: string
}

/** What would change, and after a step runs, what did. Steps with nothing to do are null or empty. */
export type EpsilonKitUninstallPlan = {
  /** Main retains the approved daemon identities for this preview. */
  readonly planId?: string
  installKind: EpsilonKitUninstallInstallKind
  agents: EpsilonKitUninstallAgentEntry[]
  cliCommand: (EpsilonKitUninstallSimpleEntry & { commandName: string }) | null
  backgroundService: EpsilonKitUninstallSimpleEntry | null
  hookScripts: EpsilonKitUninstallSimpleEntry | null
  hosts: EpsilonKitUninstallHostEntry[]
  /** This machine's terminal daemon, present only while one is running; stopping it ends open terminals. */
  terminalDaemon: EpsilonKitUninstallSimpleEntry | null
  /** Set when another EpsilonKit build (stable, RC or dev) still uses the shared hooks. */
  otherEpsilonKitBuildName: string | null
  /** The app bundle, AppImage or install folder to reveal, when there is one. */
  appPath: string | null
  /** The command that deletes the app when the OS needs one (Homebrew, apt, dnf). */
  removeAppCommand: string | null
}

export type EpsilonKitUninstallCommitPlanResult =
  | { status: 'committed'; plan: EpsilonKitUninstallPlan }
  | { status: 'reconfirm'; plan: EpsilonKitUninstallPlan }

export type EpsilonKitUninstallRunStepArgs = {
  step: EpsilonKitUninstallStep
  /** Retry only these agents or hosts. */
  only?: string[]
}

export type EpsilonKitUninstallFinishAction = 'quit' | 'reveal-app' | 'open-windows-uninstaller'
