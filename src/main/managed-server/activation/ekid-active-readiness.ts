import { endEkidLaunchBlockStreaksOn } from './ekid-launch-blocked'
import { evaluateEkidActivation, type EkidActivationExpectation } from './ekid-activation-gate'
import {
  ekidLivenessProbeCommand,
  parseEkidLiveness,
  type EkidLaunchSpec,
  type EkidReadinessParse
} from '../install/ekid-remote-launch'
import {
  execEkidRemote,
  launchEkidAndAwaitReadiness,
  type EkidRemoteExecTarget
} from '../install/ekid-remote-runtime-control'
import {
  parseEkidReadinessWaitOutput,
  readEkidReadinessNowCommand
} from '../install/ekid-remote-readiness-wait'
import type { ServeReadiness } from '../../server/serve-readiness'
import { withEkidLogTail } from '../install/ekid-remote-log-tail'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

type EkidReadinessFailureVerdict = 'exited' | 'unverifiable' | 'rejected'

export class EkidActiveReadinessError extends Error {
  constructor(
    readonly verdict: EkidReadinessFailureVerdict,
    message: string
  ) {
    super(message)
    this.name = 'EkidActiveReadinessError'
  }
}

/** A launched ekid that did not publish acceptable readiness; inspection failures stay the base error. */
export class EkidLaunchReadinessError extends EkidActiveReadinessError {
  constructor(
    verdict: EkidReadinessFailureVerdict,
    message: string,
    /** A setup deferral code, when the host proved why the launch failed. */
    readonly code?: string
  ) {
    super(verdict, message)
    this.name = 'EkidLaunchReadinessError'
  }
}

function gatedReadiness(
  parsed: EkidReadinessParse,
  expectation: EkidActivationExpectation,
  label: string
): ServeReadiness {
  const readiness = parsed.state === 'ready' ? parsed.readiness : null
  const verdict = evaluateEkidActivation(readiness, expectation)
  if (verdict.decision === 'reject') {
    throw new EkidActiveReadinessError(
      'rejected',
      `${label} failed its readiness check: ${verdict.reason}`
    )
  }
  if (!readiness) {
    throw new EkidActiveReadinessError(
      'rejected',
      `${label} passed activation without a readiness payload.`
    )
  }
  const coverage = ekidDaemonCoverageRefusal(readiness)
  if (coverage) {
    throw new EkidActiveReadinessError('rejected', `${label} ${coverage}`)
  }
  return readiness
}

/** Require PTY self-test coverage, or handshake on platforms that cannot spawn-probe. Older slots without coverage metadata retain the identity-only gate. */
function ekidDaemonCoverageRefusal(readiness: ServeReadiness): string | null {
  const health = readiness.health
  const coverage = health?.terminalDaemon?.selfTest?.coverage
  if (!health || coverage === undefined || coverage === 'pty-spawn') {
    return null
  }
  if (coverage === 'handshake' && health.platform === 'win32') {
    return null
  }
  return (
    `reported terminal-daemon coverage '${String(coverage)}', which does not prove a PTY can ` +
    `be created on ${health.platform}.`
  )
}

export async function probeActiveEkidReadiness(
  target: EkidRemoteExecTarget & { remoteInstallDir: string },
  expectation: EkidActivationExpectation
): Promise<ServeReadiness> {
  assertActiveEkidLive(
    await execEkidRemote(target, ekidLivenessProbeCommand(target.host, target.remoteInstallDir)),
    expectation
  )
  const readiness = activeEkidReadinessFromOutput(
    target.host,
    await execEkidRemote(
      target,
      readEkidReadinessNowCommand(target.host, target.remoteInstallDir)
    ),
    expectation
  )
  // The active slot is live and ready: an earlier run of launch refusals on this host is over.
  endEkidLaunchBlockStreaksOn(target.conn)
  return readiness
}

/** Throws unless the liveness probe's answer proves the active slot's process is running. */
export function assertActiveEkidLive(
  livenessOutput: string,
  expectation: EkidActivationExpectation
): void {
  const liveness = parseEkidLiveness(livenessOutput)
  if (liveness === 'DEAD') {
    throw new EkidActiveReadinessError(
      'exited',
      `ekid ${expectation.fullVersion} is recorded active but its process has exited.`
    )
  }
  if (liveness === 'NEVER_LAUNCHED') {
    throw new EkidActiveReadinessError(
      'exited',
      `ekid ${expectation.fullVersion} is recorded active but was never started from its install directory.`
    )
  }
  if (liveness !== 'LIVE') {
    throw new EkidActiveReadinessError(
      'unverifiable',
      `ekid ${expectation.fullVersion} process state is unverifiable.`
    )
  }
}

export function activeEkidReadinessFromOutput(
  host: RemoteHostPlatform,
  readinessOutput: string,
  expectation: EkidActivationExpectation
): ServeReadiness {
  return gatedReadiness(
    parseEkidReadinessWaitOutput(host, readinessOutput),
    expectation,
    'The active ekid'
  )
}

/** Accept recovery/rollback launches only when they prove the expected build. */
export async function launchEkidSlotAndAwaitReadiness(
  target: EkidRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: EkidLaunchSpec,
  expectation: EkidActivationExpectation
): Promise<ServeReadiness> {
  const parsed = await launchEkidAndAwaitReadiness(target, spec)
  try {
    return gatedReadiness(parsed, expectation, `ekid ${spec.fullVersion}`)
  } catch (error) {
    if (!(error instanceof EkidActiveReadinessError)) {
      throw error
    }
    const message = await withEkidLogTail(target, spec.remoteInstallDir, error.message)
    throw new EkidLaunchReadinessError(error.verdict, message)
  }
}
