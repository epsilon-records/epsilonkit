import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  isEkidUncountedTerminalsDeferral,
  EKID_UPDATE_TERMINALS_RUNNING_CODE
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import {
  getEkidSshDeployment,
  type KnownRuntimeEnvironment,
  type EkidSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { getManagedEkidFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'
import type { ServeReadiness } from '../../server/serve-readiness'
import { computeLocalEkidBuildHash } from '../install/ekid-local-build-hash'

import type { EkidHostTarget } from '../install/ekid-host-transport'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import {
  admitConfirmedIncumbent,
  admitEkidRecordForIntent,
  type EkidUpdateIntent
} from './ekid-managed-update-decision'
import {
  type EkidTerminalCensus,
  UNVERIFIABLE_EKID_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { probeActiveEkidReadiness } from '../activation/ekid-active-readiness'
import { resolveEkidRemoteContext, type EkidRemoteContext } from '../install/ekid-remote-context'
import { EKID_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'

const EKID_BIND_HOST = '127.0.0.1'

// Pinned slots must fail on absent markers rather than silently use host Node.
const MANAGED_EKID_LEGACY_NODE_PATH = ''

export function requireManagedEkidInfrastructure() {
  const targetStore = requireManagedEkidTargetStore()
  const connectionManager = getSshConnectionManager()
  if (!connectionManager) {
    throw new Error(
      'SSH is unavailable on this client; this host’s EpsilonKit server is unverifiable.'
    )
  }
  return { connectionManager, targetStore, claims: targetStore.getEkidRuntimeClaims() }
}

export function requireManagedEkidTargetStore() {
  const targetStore = getSshTargetRegistryStore()
  if (!targetStore) {
    throw new Error(
      'SSH target state is unavailable; this host’s EpsilonKit server is unverifiable.'
    )
  }
  return targetStore
}

export const WSL_HOST_SERVER_ACTION_MESSAGE =
  'EpsilonKit runs this server in a WSL distro for you. To stop it, remove the WSL host in EpsilonKit; to remove the host without contacting its distro, run `eki environment forget --environment <name> --yes`.'

export async function requireManagedEkidEnvironment(
  userDataPath: string,
  selector: string
): Promise<{ environment: KnownRuntimeEnvironment; deployment: EkidSshDeploymentLink }> {
  const environment = await resolveEnvironment(userDataPath, selector)
  const deployment = getEkidSshDeployment(environment)
  // #49180: a WSL host's server is stopped by removing the host, not by these SSH actions.
  if (environment.ekidDeployment?.kind === 'wsl') {
    throw new Error(WSL_HOST_SERVER_ACTION_MESSAGE)
  }
  if (!deployment || environment.connectionDependency !== 'ssh-tunnel') {
    throw new Error('This server is not managed through an ekid SSH deployment.')
  }
  return { environment, deployment }
}

export async function resolveLinkedEkidContext(
  environment: KnownRuntimeEnvironment,
  deployment: EkidSshDeploymentLink,
  signal?: AbortSignal
): Promise<EkidRemoteContext> {
  const { connectionManager, targetStore } = requireManagedEkidInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  if (
    !target ||
    target.generation !== deployment.sshTargetGeneration ||
    getManagedEkidFenceEnvironmentId(target) !== environment.id
  ) {
    throw new Error('The SSH registration for this host’s EpsilonKit server is no longer valid.')
  }
  const connection = await connectionManager.connect(target)
  return resolveEkidRemoteContext(target, connection, signal)
}

export function managedEkidSlot(
  context: EkidRemoteContext<EkidHostTarget>,
  port: number,
  signal?: AbortSignal
) {
  return {
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    nodePath: MANAGED_EKID_LEGACY_NODE_PATH,
    userDataDir: context.userDataDir,
    bindHost: EKID_BIND_HOST,
    port,
    signal
  }
}

export function managedEkidInstallDir(
  context: EkidRemoteContext<EkidHostTarget>,
  version: string
): string {
  return computeRemoteInstallDir(
    EKID_INSTALL_MODEL,
    context.remoteHome,
    version,
    context.host.pathFlavor
  )
}

/** Accept readiness only from the build this client holds. */
export function probeManagedEkidReadiness(
  context: EkidRemoteContext<EkidHostTarget>,
  localEkidDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<ServeReadiness> {
  return probeActiveEkidReadiness(
    {
      conn: context.connection,
      host: context.host,
      remoteInstallDir: managedEkidInstallDir(context, fullVersion),
      signal
    },
    { buildHash: computeLocalEkidBuildHash(localEkidDir), fullVersion }
  )
}

export function managedEkidDeployPolicy(
  context: Pick<EkidRemoteContext<EkidHostTarget>, 'activationRecord'>,
  appVersion: string,
  intent: EkidUpdateIntent,
  /** Update anyway's confirmed incumbent: a build activated since then is refused. */
  confirmed?: { incumbentVersion: string | null }
): {
  census: EkidTerminalCensus
  recountCensus: () => Promise<EkidTerminalCensus>
  releaseIncumbentAdmission: () => Promise<void>
  censusRecord: EkidActivationRecord
  admitRecord: (record: EkidActivationRecord, candidateVersion: string) => string | null
} {
  // Only the active daemon can count sessions; guessing zero risks restarting live terminals.
  const census: EkidTerminalCensus = context.activationRecord.active
    ? UNVERIFIABLE_EKID_TERMINAL_CENSUS
    : { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  return {
    census,
    recountCensus: async () => census,
    releaseIncumbentAdmission: async () => {},
    censusRecord: context.activationRecord,
    // Only the fenced read can reject newer migrated state or rolled-back builds on this unlinked path.
    admitRecord: confirmed
      ? admitConfirmedIncumbent(
          admitEkidRecordForIntent(intent, appVersion),
          confirmed.incumbentVersion
        )
      : admitEkidRecordForIntent(intent, appVersion)
  }
}

// Force can override live terminal counts, and an answered uncounted census once the planner proves no daemon is running.
export function isForceableEkidDeferral(deferral: { code: string; forceable?: true }): boolean {
  return (
    deferral.code === EKID_UPDATE_TERMINALS_RUNNING_CODE ||
    (deferral.forceable === true && isEkidUncountedTerminalsDeferral(deferral.code))
  )
}
