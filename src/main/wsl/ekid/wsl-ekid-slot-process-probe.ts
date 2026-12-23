/** Whether any process runs from an ekid slot: its server, or a terminal daemon a candidate spawned there, which outlives the candidate's stop. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { posixProcessArgsShellFunction } from '../../managed-server/install/ekid-remote-host-support'
import { isEkidInstallDirLive } from '../../managed-server/install/ekid-remote-gc'
import {
  execCommand,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { EkidSlotOptions } from '../../managed-server/activation/ekid-recovery-slot'

// Every shell running this probe carries it in argv, so the probe never counts itself.
const PROBE_MARKER = '__ORCA_SLOT_PROCESS_PROBE__'

/** Prints LIVE, DEAD or UNKNOWN; anything unreadable is UNKNOWN. */
export function wslEkidSlotProcessProbeCommand(
  host: RemoteHostPlatform,
  slotDir: string,
  userDataDir: string
): string {
  const slot = quotePosixShell(`${slotDir.replace(/\/+$/u, '')}/`)
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  const inSlot =
    'grep -F -e "$ekid_slot" -e "$ekid_real/" | ' + `grep -vF -- ${PROBE_MARKER} | grep -q .`
  return [
    `ekid_slot=${slot}; ekid_ddir=${daemonDir}; : ${PROBE_MARKER};`,
    // Node realpaths its entry, so a daemon behind a symlinked home names the resolved slot.
    'ekid_real=$(cd "$ekid_slot" 2>/dev/null && pwd -P) && [ -n "$ekid_real" ] || { echo UNKNOWN; exit 0; };',
    posixProcessArgsShellFunction(),
    // A live daemon whose pid file names it must be identified, not skipped.
    'for ekid_df in "$ekid_ddir"/daemon-v*.pid; do [ -f "$ekid_df" ] || continue;',
    'ekid_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$ekid_df" | head -n 1);',
    '[ -n "$ekid_dp" ] || continue; kill -0 "$ekid_dp" 2>/dev/null || continue;',
    'ekid_da=$(ekid_args "$ekid_dp") || { echo UNKNOWN; exit 0; };',
    `printf '%s\\n' "$ekid_da" | ${inSlot} && { echo LIVE; exit 0; };`,
    'done;',
    // Capture first so the filters below never list themselves.
    'if ekid_all=$(ps -ww -eo args= 2>/dev/null) && [ -n "$ekid_all" ]; then :;',
    'elif [ -r /proc/self/cmdline ]; then',
    'ekid_all=$(for ekid_p in /proc/[0-9]*; do tr "\\000" " " < "$ekid_p/cmdline" 2>/dev/null; echo; done);',
    'else echo UNKNOWN; exit 0; fi;',
    `if printf '%s\\n' "$ekid_all" | ${inSlot}; then echo LIVE; else echo DEAD; fi`
  ].join(' ')
}

/** True unless both the server's pid file and a process scan prove nothing runs from the slot. */
export async function isWslEkidSlotInUse(
  slot: EkidSlotOptions,
  slotDir: string
): Promise<boolean> {
  if (await isEkidInstallDirLive(slot, slotDir)) {
    return true
  }
  try {
    const answer = await execCommand(
      slot.conn,
      wslEkidSlotProcessProbeCommand(slot.host, slotDir, slot.userDataDir),
      { wrapCommand: true, signal: slot.signal }
    )
    return answer.trim().split('\n').at(-1)?.trim() !== 'DEAD'
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return true
  }
}
