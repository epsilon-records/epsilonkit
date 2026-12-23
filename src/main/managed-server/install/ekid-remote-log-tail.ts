// Decorate logged errors with a bounded redacted host tail, never telemetry; missing host evidence preserves the original failure.
import { redactString } from '../../../shared/observability/redactor'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { EKID_LOG_FILENAME } from './ekid-remote-host-support'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  ekidWindowsSlotOpCommand,
  readEkidWindowsEncodedAnswer
} from './ekid-remote-windows-node'
import { EKID_WINDOWS_LOG_TAIL_MARKER } from '../host-state/ekid-windows-host-script'
import type { EkidRemoteExecTarget } from './ekid-remote-runtime-control'

export const EKID_LOG_TAIL_LINES = 40
export const EKID_LOG_TAIL_MAX_BYTES = 8 * 1024
// Error decoration must not add an unbounded delay.
const EKID_LOG_TAIL_TIMEOUT_MS = 10_000

export function ekidLogTailCommand(host: RemoteHostPlatform, slotDir: string): string {
  const log = joinRemotePath(host, slotDir, EKID_LOG_FILENAME)
  if (isWindowsRemoteHost(host)) {
    return ekidWindowsSlotOpCommand(host, slotDir, 'log-tail', [
      log,
      String(EKID_LOG_TAIL_MAX_BYTES)
    ])
  }
  return `tail -c ${EKID_LOG_TAIL_MAX_BYTES} ${quotePosixShell(log)} 2>/dev/null || true`
}

export function parseEkidLogTail(host: RemoteHostPlatform, output: string): string | null {
  const raw = isWindowsRemoteHost(host)
    ? (readEkidWindowsEncodedAnswer(output, EKID_WINDOWS_LOG_TAIL_MARKER) ?? '')
    : output
  const bounded = Buffer.from(raw, 'utf8').subarray(-EKID_LOG_TAIL_MAX_BYTES).toString('utf8')
  const lines = bounded.replace(/\s+$/u, '').split(/\r?\n/u).slice(-EKID_LOG_TAIL_LINES)
  const tail = redactString(lines.join('\n'))
  return tail.trim() ? tail : null
}

async function readEkidLogTail(
  target: EkidRemoteExecTarget,
  slotDir: string
): Promise<string | null> {
  try {
    // Observe cancellation failures without reusing the already-aborted request signal.
    const output = await execCommand(target.conn, ekidLogTailCommand(target.host, slotDir), {
      wrapCommand: target.host.commandDialect !== 'powershell',
      timeoutMs: EKID_LOG_TAIL_TIMEOUT_MS
    })
    return parseEkidLogTail(target.host, output)
  } catch (error) {
    console.warn('[ssh] Could not read the ekid.log tail:', error)
    return null
  }
}

export async function withEkidLogTail(
  target: EkidRemoteExecTarget,
  slotDir: string,
  message: string
): Promise<string> {
  const tail = await readEkidLogTail(target, slotDir)
  return tail ? `${message}\nLast lines of ekid.log:\n${tail}` : message
}
