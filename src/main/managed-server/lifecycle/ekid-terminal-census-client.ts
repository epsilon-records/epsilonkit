/** Unknown failures, including older hosts without census support, stay unverifiable and never mean zero live terminals. */
import {
  EKID_MANAGED_STOP_FENCE_RUNTIME_CAPABILITY,
  EKID_TERMINAL_CENSUS_RUNTIME_CAPABILITY
} from '../../../shared/remote-runtime/protocol/ekid-runtime-capabilities'
import { ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES } from '../../../shared/remote-runtime/protocol/electron-remote-runtime-client-capabilities'
import type { PairedRuntimeConnection } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import {
  getPreferredPairedRuntimeConnection,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  EKID_TERMINAL_CENSUS_METHOD,
  EkidTerminalCensusSchema,
  type EkidTerminalCensus,
  UNVERIFIABLE_EKID_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { sendRemoteRuntimeRequestOnSocket } from '../../../shared/remote-runtime/requests/remote-runtime-request-socket'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import { ensureEkidManagedTunnel } from './ekid-managed-tunnel'
import { verifyEkidManagedServing } from './ekid-managed-serving-verify'

export type EkidTerminalCensusRequestOptions = {
  releaseFinishedAutomationTerminals?: boolean
  /** Close the server's terminal admission this long before counting; 0 reopens it. */
  closeAdmissionForMs?: number
  admissionFenceId?: string
}

/** Wake idle servers behind ensured tunnels; failed wake/tunnel stays unverifiable. */
export async function collectManagedTerminalCensus(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  record: EkidActivationRecord,
  timeoutMs = 15_000,
  options: EkidTerminalCensusRequestOptions = {}
): Promise<EkidTerminalCensus> {
  if (!record.active) {
    return { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  }
  const activatedAt = record.activatedAt ? Date.parse(record.activatedAt) : Number.NaN
  if (!Number.isFinite(activatedAt) || activatedAt < 0) {
    return UNVERIFIABLE_EKID_TERMINAL_CENSUS
  }
  try {
    // Use the tunnel's returned pairing; re-pairing may have retired the caller's token.
    const current = await ensureEkidManagedTunnel(userDataPath, environment.id)
    // Wake before census, except for reopen: a stopped server has no admission to release.
    if (options.closeAdmissionForMs !== 0) {
      await verifyEkidManagedServing(userDataPath, environment.id)
    }
    return await requestEkidTerminalCensus(
      getPreferredPairedRuntimeConnection(current),
      activatedAt,
      timeoutMs,
      options
    )
  } catch {
    return UNVERIFIABLE_EKID_TERMINAL_CENSUS
  }
}

export async function requestEkidTerminalCensus(
  connection: PairedRuntimeConnection,
  activatedAt: number,
  timeoutMs = 15_000,
  options: EkidTerminalCensusRequestOptions = {}
): Promise<EkidTerminalCensus> {
  try {
    const response = await sendRemoteRuntimeRequestOnSocket<unknown>(
      connection,
      EKID_TERMINAL_CENSUS_METHOD,
      {
        activatedAt,
        ...(options.releaseFinishedAutomationTerminals
          ? { releaseFinishedAutomationTerminals: true }
          : {}),
        // Older servers safely omit both unsupported admission request and reply fields.
        ...(options.closeAdmissionForMs === undefined
          ? {}
          : { closeAdmissionForMs: options.closeAdmissionForMs }),
        ...(options.admissionFenceId ? { admissionFenceId: options.admissionFenceId } : {})
      },
      timeoutMs,
      undefined,
      (status) => {
        if (
          !status.ok ||
          !status.result.capabilities?.includes(EKID_TERMINAL_CENSUS_RUNTIME_CAPABILITY)
        ) {
          throw new Error('This host’s EpsilonKit server does not report a terminal census.')
        }
        if (
          options.admissionFenceId &&
          !status.result.capabilities?.includes(EKID_MANAGED_STOP_FENCE_RUNTIME_CAPABILITY)
        ) {
          throw new Error(
            'This host’s EpsilonKit server does not support a managed stop admission fence.'
          )
        }
      },
      undefined,
      ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES,
      undefined,
      undefined
    )
    return response.ok
      ? { ...EkidTerminalCensusSchema.parse(response.result), answered: true }
      : UNVERIFIABLE_EKID_TERMINAL_CENSUS
  } catch {
    return UNVERIFIABLE_EKID_TERMINAL_CENSUS
  }
}
