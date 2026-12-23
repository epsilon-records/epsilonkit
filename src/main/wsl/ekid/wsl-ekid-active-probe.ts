/**
 * WSL reads an active slot's liveness, readiness and pid in one guest command; SSH keeps
 * `probeActiveEkidReadiness`'s separate reads. The answers are judged exactly as those are.
 */
import type { EkidHostTarget } from '../../managed-server/install/ekid-host-transport'
import type { EkidRemoteContext } from '../../managed-server/install/ekid-remote-context'
import { ekidLivenessProbeCommand } from '../../managed-server/install/ekid-remote-launch'
import { readEkidReadinessNowCommand } from '../../managed-server/install/ekid-remote-readiness-wait'
import { execEkidRemote } from '../../managed-server/install/ekid-remote-runtime-control'
import { EKID_PID_FILENAME } from '../../managed-server/install/ekid-remote-host-support'
import { managedEkidInstallDir } from '../../managed-server/lifecycle/ekid-managed-runtime-context'
import {
  activeEkidReadinessFromOutput,
  assertActiveEkidLive,
  EkidActiveReadinessError
} from '../../managed-server/activation/ekid-active-readiness'
import { computeLocalEkidBuildHash } from '../../managed-server/install/ekid-local-build-hash'
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { EKID_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-server-launch-env'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'

const SECTION_END = '__ORCA_WSL_ACTIVE_PROBE_END__'
const WSL_HOST_LAUNCH = '__ORCA_WSL_HOST_LAUNCH__'
const OTHER_LAUNCH = '__ORCA_OTHER_LAUNCH__'

/**
 * How the serving ekid was started: by a WSL host (it carries the marker), some other way
 * (usually an SSH host pointed at the distro, #43632), or unknown when its environment is unreadable.
 */
export type WslEkidLaunchMode = 'wsl-host' | 'other' | 'unknown'

type WslContext = EkidRemoteContext<EkidHostTarget>

function pidFile(context: WslContext, fullVersion: string): string {
  return quotePosixShell(
    joinRemotePath(context.host, managedEkidInstallDir(context, fullVersion), EKID_PID_FILENAME)
  )
}

function pidCommand(context: WslContext, fullVersion: string): string {
  return `cat ${pidFile(context, fullVersion)} 2>/dev/null || true`
}

/**
 * The readiness file says nothing of the launch, so read the process's own environment. An
 * unreadable or empty one (another user's process, a kernel thread) prints nothing: unknown.
 */
function launchModeCommand(context: WslContext, fullVersion: string): string {
  return (
    `ekid_lp=$(cat ${pidFile(context, fullVersion)} 2>/dev/null); case "$ekid_lp" in "" | *[!0-9]*) ;; ` +
    `*) ekid_le=$(tr '\\0' '\\n' 2>/dev/null < "/proc/$ekid_lp/environ"); ` +
    `if [ -n "$ekid_le" ]; then if printf '%s\\n' "$ekid_le" | ` +
    `grep -qx ${quotePosixShell(`${EKID_WSL_HOST_ENV}=1`)}; then echo ${WSL_HOST_LAUNCH}; ` +
    `else echo ${OTHER_LAUNCH}; fi; fi;; esac`
  )
}

function parseLaunchMode(output: string): WslEkidLaunchMode {
  // A pid file without its newline runs the pid and the answer together.
  return output.includes(WSL_HOST_LAUNCH)
    ? 'wsl-host'
    : output.includes(OTHER_LAUNCH)
      ? 'other'
      : 'unknown'
}

function parsePid(output: string): number | null {
  const pid = Number.parseInt(output, 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export async function readWslEkidPid(
  context: WslContext,
  fullVersion: string,
  signal?: AbortSignal
): Promise<number | null> {
  return parsePid(
    await execCommand(context.connection, pidCommand(context, fullVersion), { signal })
  )
}

/** Each section ends with a marker on its own line; the newline before it is the probe's own. */
export function wslEkidActiveProbeCommand(context: WslContext, fullVersion: string): string {
  const installDir = managedEkidInstallDir(context, fullVersion)
  const end = `printf '\\n%s\\n' ${SECTION_END}`
  return [
    ekidLivenessProbeCommand(context.host, installDir),
    end,
    readEkidReadinessNowCommand(context.host, installDir),
    end,
    pidCommand(context, fullVersion),
    // Same section as the pid: parsePid reads only its first number.
    launchModeCommand(context, fullVersion)
  ].join('\n')
}

export async function probeWslActiveEkid(
  context: WslContext,
  localEkidDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<{ readiness: ServeReadiness; pid: number | null; launch: WslEkidLaunchMode }> {
  const output = await execEkidRemote(
    { conn: context.connection, host: context.host, signal },
    wslEkidActiveProbeCommand(context, fullVersion)
  )
  const sections = output.split(`\n${SECTION_END}\n`)
  if (sections.length !== 3) {
    throw new EkidActiveReadinessError(
      'unverifiable',
      `ekid ${fullVersion} process state is unverifiable.`
    )
  }
  const [liveness = '', readiness = '', pid = ''] = sections
  const expectation = { buildHash: computeLocalEkidBuildHash(localEkidDir), fullVersion }
  assertActiveEkidLive(liveness, expectation)
  return {
    readiness: activeEkidReadinessFromOutput(context.host, readiness, expectation),
    pid: parsePid(pid),
    launch: parseLaunchMode(pid)
  }
}
