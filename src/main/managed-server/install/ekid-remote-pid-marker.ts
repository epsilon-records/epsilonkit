import { EKID_BUN_RUNTIME_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { PRIMARY_RUNTIME_METADATA_FILE } from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import { E2EE_KEYPAIR_FILENAME } from '../../../shared/remote-runtime/host-store/runtime-e2ee-keypair-file'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { EKID_LOCK_FILE_NAME } from '../../ekid/instance-lock/ekid-instance-lock'
import { HOST_INSTALLATION_FILENAME } from '../../runtime/hosts/platform-probe/host-descriptor'
import { DEVICE_REGISTRY_FILENAME } from '../../runtime/rpc/server/pairing/mobile-pairing-files'
import {
  EKID_LAUNCH_MACHINE_COMMAND,
  EKID_PID_FILENAME,
  EKID_PID_MACHINE_FILENAME,
  EKID_READINESS_MAX_BYTES,
  POSIX_NO_SUCH_PROCESS_CASE,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './ekid-remote-host-support'
import { posixCurrentBootIdentityAssignment } from './remote-install-lock-boot-identity'
import { posixEndedPidNamespaceShellFunction } from './ekid-ended-pid-namespace-shell'
import { posixLaunchMutexOwnerGoneFunction } from './ekid-launch-mutex-owner'
import { EKID_PROBE_ANSWERS, posixRelaunchProbeVerdictCases } from './ekid-relaunch-probe-verdict'

// A slot's PID marker can be empty or garbled after a crash; these shell pieces write it safely and judge it fail-closed (#51014).

/** Shell that records `value` at `path` via temp file and rename, so an interrupted write leaves no empty marker. */
export function writeEkidPidAtomicallyCommand(value: string, path: string): string {
  return `{ echo ${value} > "${path}.tmp.$$" && mv -f "${path}.tmp.$$" "${path}" || { rm -f "${path}.tmp.$$"; false; }; }`
}

/** Defines `ekid_slot_busy L S [B]` (0 another process's argv names an entry, 1 none, 2 unprovable) and `ekid_unnamed`. */
export function posixSlotProcessScanShellFunction(): string {
  // The glob expands before this shell forks a reader, so only $$ and $PPID can be the probe.
  // A listed process whose argv cannot be read may run the slot, so it is unprovable, not absent.
  const viaProc =
    'for ekid_sp in /proc/[0-9]*; do ekid_sp=${ekid_sp#/proc/}; ' +
    '{ [ "$ekid_sp" = "$$" ] || [ "$ekid_sp" = "$PPID" ]; } && continue; ' +
    'ekid_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$ekid_sp/cmdline") || ' +
    '{ [ -e "/proc/$ekid_sp" ] && return 2; continue; }; ' +
    'case "$ekid_sa" in *"$1"* | *"$2"*) return 0;; esac; ' +
    // Standalone Bun slots also run BUN_BE_BUN children (detached PTY daemon, CLI); match the server flag.
    'if [ -n "$3" ]; then case "$ekid_sa" in *"$3 --json"*) return 0;; esac; fi; done; return 1;'
  // A subshell that has not exec'd ps yet carries this shell's argv, so skip this shell's children.
  // The match is printed, not exited on, so no shell's last-pipeline-stage semantics matter.
  const viaPs =
    'ekid_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) && [ -n "$ekid_sl" ] || return 2; ' +
    'ekid_sm=$(printf "%s\\n" "$ekid_sl" | while read -r ekid_sp ekid_spp ekid_sa; do ' +
    '{ [ "$ekid_sp" = "$$" ] || [ "$ekid_sp" = "$PPID" ] || [ "$ekid_spp" = "$$" ]; } && continue; ' +
    // The leading "(" keeps older bash parsers from closing $( at the pattern's ")".
    'case "$ekid_sa" in (*"$1"* | *"$2"*) echo busy; break;; esac; ' +
    'if [ -n "$3" ]; then case "$ekid_sa" in (*"$3 --json"*) echo busy; break;; esac; fi; done); ' +
    '[ -n "$ekid_sm" ] && return 0; return 1;'
  return (
    `ekid_slot_busy() { if [ -r /proc/self/cmdline ]; then ${viaProc} fi; ${viaPs} }; ` +
    // A marker naming no PID is stale only when no process runs this slot.
    'ekid_unnamed() { ekid_slot_busy "$ekid_launcher" "$ekid_server" "$ekid_standalone"; ' +
    'case $? in 1) echo DEAD;; *) echo UNKNOWN;; esac; };'
  )
}

/** Marker line printed before the incumbent PID when a launch reuses an already-running slot process (#59592). */
export const EKID_LAUNCH_REUSED_MARKER = 'EKID_LAUNCH_REUSED'
/** Marker line printed before exiting nonzero when the launch guard aborts before spawning any process (#59592). */
export const EKID_LAUNCH_BLOCKED_MARKER = 'EKID_LAUNCH_BLOCKED'
/** Key of the line after that marker naming the refusing check, a short code that `describeEkidLaunchBlocked` spells out. */
export const EKID_LAUNCH_BLOCKED_REASON_KEY = 'EKID_LAUNCH_BLOCKED_REASON'
/** Marker line printed immediately after this launch attempt spawns a candidate process (#59592). */
export const EKID_LAUNCH_SPAWNED_MARKER = 'EKID_LAUNCH_SPAWNED'

/** Defines `ekid_matches_args ARGS` verifying strict server argv boundaries (never shells or probes mentioning the path). */
export function posixSlotServerArgsMatchShellFunction(): string {
  return (
    'ekid_matches_args() { ekid_s=$1; ' +
    'while :; do case "$ekid_s" in " "* | "\t"*) ekid_s=${ekid_s#?} ;; *) break ;; esac; done; ' +
    '[ -n "$ekid_s" ] || return 1; ' +
    'for ekid_f in --json --bind --port; do ' +
    'case "$ekid_s" in "$ekid_standalone $ekid_f" | "$ekid_standalone $ekid_f "*) return 0 ;; esac; done; ' +
    'ekid_pre=; ' +
    'for ekid_e in "$ekid_launcher" "$ekid_server"; do for ekid_f in --json --bind --port; do ' +
    'case "$ekid_s" in *" $ekid_e $ekid_f" | *" $ekid_e $ekid_f "*) ekid_pre=${ekid_s%%" $ekid_e $ekid_f"*}; break 2 ;; esac; done; done; ' +
    '[ -n "$ekid_pre" ] || return 1; ' +
    // Strip trailing runtime --flags from the end so paths containing " -- " (e.g. "/home/dev -- work/.../node") stay intact.
    'ekid_rt=$ekid_pre; while :; do case "$ekid_rt" in ' +
    '*" --"*) ekid_tail=${ekid_rt##*" "}; case "$ekid_tail" in ' +
    '--*) case "$ekid_tail" in */* | *\'"\'* | *"\'"* | *";"* | *"*"* | *"?"* | *"["*) break ;; ' +
    '*) ekid_rt=${ekid_rt%" $ekid_tail"} ;; esac ;; *) break ;; esac ;; *) break ;; esac; done; ' +
    'case "$ekid_rt" in "") return 1 ;; /*) [ -x "$ekid_rt" ] || case "$ekid_rt" in *\'"\'* | *";"* | *"|"* | *"&"* | *" -"* | *" /"*) return 1 ;; esac ;; *" "* | *"\t"*) return 1 ;; esac; ' +
    'if { [ -n "${ekid_runtime:-}" ] && [ "$ekid_rt" = "$ekid_runtime" ]; } || { [ -n "${ekid_legacy_rt:-}" ] && [ "$ekid_rt" = "$ekid_legacy_rt" ]; }; then return 0; fi; ' +
    `case "\${ekid_rt##*/}" in node | node[0-9.]* | nodejs | bun | bun[0-9.]* | ${EKID_BUN_RUNTIME_FILENAME} | electron) return 0;; *) return 1;; esac; };`
  )
}

/** Defines `ekid_slot_live_pid`: 0 found (`ekid_live_pid`), 1 confirmed none, 2 inconclusive, 3 a matching server we cannot signal: kill -0 failed with anything but ESRCH (EPERM in practice, another UID). */
export function posixSlotLivePidShellFunction(): string {
  // Under hidepid=1 or shared hosts only processes whose UID can own this slot (or unverifiable UID) make unreadable /proc cmdline inconclusive.
  const procOwnFn =
    'ekid_proc_own() { ekid_pid_state "$1"; [ $? -ne 1 ] || return 1; ekid_puid=$(stat -c %u "/proc/$1" 2>/dev/null); ' +
    '[ -z "$ekid_puid" ] || [ -z "$ekid_suid" ] || [ "$ekid_puid" = "$ekid_suid" ] || { [ -n "$ekid_puid_pid" ] && [ "$ekid_puid" = "$ekid_puid_pid" ]; }; }; '
  // Prefer one `ps` snapshot (O(1) spawns on busy hosts), falling back to raw /proc if `ps` truncates argv despite -ww, and checking raw /proc cmdline for Unicode paths (#65477).
  const viaPs =
    'ekid_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) || ekid_sl=; ' +
    'if [ -n "$ekid_sl" ] && [ -r "/proc/$$/cmdline" ]; then ekid_scl=$(tr "\\000" " " 2>/dev/null < "/proc/$$/cmdline"); ekid_sps=$(ps -ww -o args= -p "$$" 2>/dev/null); [ "${#ekid_sps}" -lt "$(( ${#ekid_scl} - 4 ))" ] && ekid_sl=; fi; ' +
    'if [ -n "$ekid_sl" ]; then ' +
    'ekid_ps_res=$(printf "%s\\n" "$ekid_sl" | { ekid_ps_hit=0; while read -r ekid_sp ekid_spp ekid_sa; do ' +
    '{ [ "$ekid_sp" = "$$" ] || [ "$ekid_sp" = "$PPID" ] || [ "$ekid_spp" = "$$" ]; } && continue; ' +
    'if ekid_matches_args "$ekid_sa"; then ' +
    'ekid_pid_state "$ekid_sp"; case $? in (0) printf "PID:%s\\n" "$ekid_sp"; ekid_ps_hit=1; break;; (2) printf "EPERM\\n"; ekid_ps_hit=1; break;; esac; fi; ' +
    'case "$ekid_sa" in (\\[?*) if [ -e "/proc/$ekid_sp" ] && [ ! -r "/proc/$ekid_sp/cmdline" ] && ekid_proc_own "$ekid_sp"; then printf "UNK\\n"; ekid_ps_hit=1; break; fi ;; (*"ekid.js"* | *"ekid-server.js"* | *"/ekid --"*) ' +
    'if [ -r "/proc/$ekid_sp/cmdline" ]; then ' +
    'if ekid_raw=$(tr "\\000" " " 2>/dev/null < "/proc/$ekid_sp/cmdline"); then ' +
    'if ekid_matches_args "$ekid_raw"; then ekid_pid_state "$ekid_sp"; case $? in (0) printf "PID:%s\\n" "$ekid_sp"; ekid_ps_hit=1; break;; (2) printf "EPERM\\n"; ekid_ps_hit=1; break;; esac; fi; ' +
    'elif [ -e "/proc/$ekid_sp" ] && ekid_proc_own "$ekid_sp"; then printf "UNK\\n"; ekid_ps_hit=1; break; fi; ' +
    'elif [ -e "/proc/$ekid_sp" ] && [ -r /proc/self/cmdline ] && ekid_proc_own "$ekid_sp"; then printf "UNK\\n"; ekid_ps_hit=1; break; fi;; esac; done; [ "$ekid_ps_hit" = 0 ] && printf "NONE\\n"; }); ' +
    'case "$ekid_ps_res" in PID:*) ekid_live_pid=${ekid_ps_res#PID:}; return 0;; NONE) return 1;; EPERM) return 3;; *) return 2;; esac; fi; '
  const viaProc =
    '[ -r /proc/self/cmdline ] || return 2; ' +
    'ekid_unreadable=0; ' +
    'for ekid_sp in /proc/[0-9]*; do ekid_sp=${ekid_sp#/proc/}; ' +
    '{ [ "$ekid_sp" = "$$" ] || [ "$ekid_sp" = "$PPID" ]; } && continue; ' +
    'ekid_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$ekid_sp/cmdline") || ekid_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$ekid_sp/cmdline") || { ekid_proc_own "$ekid_sp" && ekid_unreadable=1; continue; }; ' +
    'if ekid_matches_args "$ekid_sa"; then ekid_pid_state "$ekid_sp"; case $? in 0) ekid_live_pid=$ekid_sp; return 0;; 2) return 3;; esac; fi; done; ' +
    '[ "$ekid_unreadable" = 1 ] && return 2; return 1;'
  return `${procOwnFn}ekid_slot_live_pid() { ekid_live_pid=; if [ -r /proc/self/cmdline ]; then ekid_suid=$(stat -c %u "$ekid_ldir" 2>/dev/null || id -u 2>/dev/null); ekid_puid_pid=$(stat -c %u "$ekid_pid" 2>/dev/null); fi; ${viaPs}${viaProc} };`
}

/** Assigns `ekid_lboot` (boot + PID-namespace identity) and `ekid_pns` (Linux PID-ns inode) consistently across mutex holders. */
export function posixLaunchBootIdentityAssignment(host: RemoteHostPlatform): string {
  const pidNs =
    host.os === 'darwin'
      ? 'ekid_pns=;'
      : 'ekid_pns=$(readlink /proc/self/ns/pid 2>/dev/null); ekid_pns=${ekid_pns#*:}; ' +
        'if [ -z "$ekid_lboot" ] && [ -n "$kernel_boot_id" ] && [ -n "$ekid_pns" ]; then ekid_lboot="linux:$kernel_boot_id:/$ekid_pns"; ' +
        'elif [ -n "$ekid_lboot" ] && [ -n "$ekid_pns" ]; then case "$ekid_lboot" in *:*:*) ekid_lboot="$ekid_lboot/$ekid_pns" ;; *:*) ekid_lboot="$ekid_lboot:$ekid_pns" ;; esac; fi;'
  return `${posixCurrentBootIdentityAssignment(host, 'ekid_lboot')} ${pidNs}`
}

/** Assigns validated persistent `ekid_lmid` matching `profileStateAccessMachineIdentity()` (rejecting all-zero placeholders). */
export function posixMachineIdAssignment(host: RemoteHostPlatform): string {
  return host.os === 'darwin'
    ? 'ekid_lmid=$(ioreg -rd1 -c IOPlatformExpertDevice 2>/dev/null | sed -n \'s/.*"IOPlatformUUID" = "\\([^"]*\\)".*/\\1/p\' | head -n 1 | tr "A-Z" "a-z"); case "$ekid_lmid" in *[!0-9a-f-]* | 00000000-0000-0000-0000-000000000000) ekid_lmid= ;; ????????-????-????-????-????????????) ;; *) ekid_lmid= ;; esac;'
    : 'ekid_lmid=$(cat /etc/machine-id 2>/dev/null || cat /var/lib/dbus/machine-id 2>/dev/null || :); ekid_lmid=$(printf "%s" "$ekid_lmid" | tr "A-Z" "a-z"); case "$ekid_lmid" in *[!0-9a-f]* | 00000000000000000000000000000000) ekid_lmid= ;; ????????????????????????????????) ;; *) ekid_lmid= ;; esac;'
}

/** Per-slot mutex + live-incumbent guard so duplicate/concurrent launches never clobber live markers (#59592). */
export function posixSlotLaunchGuardCommands(args: {
  host: RemoteHostPlatform
  lockPath: string
  pidFile: string
  readinessFile: string
  slotBootTag: string
  crossNsProbe: string
  launcher: string
  server: string
  standalone: string
  legacyNodePath?: string
}): string[] {
  const machineIdAssignment = posixMachineIdAssignment(args.host)
  const dataRootOwnedCheck =
    // Prove userDataDir belongs to this host/launch before treating REFUSED or CLEAN probes as exit evidence.
    'ekid_data_root_owned=0; if [ "$ekid_is_local_fs" = 1 ] || [ "$ekid_same_machine" = 1 ]; then ' +
    'if [ -n "$ekid_pb" ]; then [ "$(cat "$ekid_data_boot" 2>/dev/null)" = "$ekid_pb" ] && ekid_data_root_owned=1; ' +
    'elif [ "$ekid_is_local_fs" = 1 ]; then ekid_pm_bid=$(head -n 1 "$ekid_pm_file" 2>/dev/null); ekid_cur_bid=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); ' +
    '[ -n "$ekid_pm_bid" ] && [ "$ekid_pm_bid" = "$ekid_cur_bid" ] && ekid_legacy_data_owned && ekid_data_root_owned=1; fi; fi;'
  const bootTimeAssignment =
    args.host.os === 'darwin'
      ? 'ekid_bt=${ekid_lboot#darwin:};'
      : 'ekid_bt=$(while read -r ekid_k ekid_v _; do [ "$ekid_k" = "btime" ] && { printf "%s" "$ekid_v"; break; }; done < /proc/stat 2>/dev/null);'
  const localPathCheckFn =
    args.host.os === 'darwin'
      ? 'ekid_path_is_local() { [ "$(df -l "$1" 2>/dev/null | wc -l)" -ge 2 ]; };'
      : 'ekid_path_is_local() { ' +
        'ekid_mp=$(stat -c %m "$1" 2>/dev/null); ' +
        'case "$ekid_mp" in /*) ;; *) ekid_mp=$(df -P "$1" 2>/dev/null | { read -r _; read -r _ _ _ _ _ ekid_m && printf "%s" "$ekid_m"; }) ;; esac; ' +
        'case "$ekid_mp" in *" "* | *"\\\\"*) ekid_mp_esc=$(printf "%s" "$ekid_mp" | sed \'s/\\\\/\\\\134/g; s/ /\\\\040/g\') ;; *) ekid_mp_esc=$ekid_mp ;; esac; ' +
        'ekid_fstype=; ekid_fsrc=; ' +
        'if [ -n "$ekid_mp_esc" ] && [ -r /proc/self/mountinfo ]; then ' +
        'while read -r _ _ _ _ ekid_m5 ekid_mrest; do ' +
        'if [ "$ekid_m5" = "$ekid_mp_esc" ]; then ekid_mafter=${ekid_mrest#*" - "}; ' +
        'if [ "$ekid_mafter" != "$ekid_mrest" ]; then ekid_fstype=${ekid_mafter%% *}; ekid_fsrc=${ekid_mafter#* }; ekid_fsrc=${ekid_fsrc%% *}; fi; fi; ' +
        'done < /proc/self/mountinfo; fi; ' +
        'case "$ekid_fsrc" in //*) ekid_fstype= ;; /dev/*) ;; *:*) ekid_fstype= ;; esac; ' +
        'case "$ekid_fstype" in ' +
        'ext2 | ext3 | ext4 | xfs | btrfs | zfs | f2fs | jfs | reiserfs | bcachefs | tmpfs | ramfs | overlay | overlayfs | ecryptfs | vfat | exfat | ntfs | ntfs3 | apfs | hfsplus | ufs | nilfs2 | erofs | squashfs) return 0 ;; ' +
        'fuseblk) case "$ekid_fsrc" in /dev/*) return 0 ;; esac ;; esac; return 1; };'
  const devFlag = args.host.os === 'darwin' ? '-f %d' : '-c %d'
  const fileMtimeExpr = (varName: string): string =>
    args.host.os === 'darwin'
      ? `stat -f %m "$${varName}" 2>/dev/null`
      : `stat -c %Y "$${varName}" 2>/dev/null`
  const flockAcquire =
    args.host.os === 'darwin'
      ? ''
      : 'if ekid_path_is_local "$ekid_sd" && command -v flock >/dev/null 2>&1 && { command exec 9>>"$ekid_llock.flk"; } 2>/dev/null; then while :; do ekid_fe=$(LC_ALL=C flock -x -n 9 2>&1); ekid_fr=$?; if [ "$ekid_fr" -eq 0 ]; then ekid_flk=flock; break; elif [ "$ekid_fr" -eq 1 ] && [ -z "$ekid_fe" ]; then [ "$(date +%s)" -ge "$ekid_lend" ] && ekid_guard_abort M1; ekid_wstep; else exec 9>&-; break; fi; done; fi; '
  const localRebootCheck =
    `ekid_pm_mt=$(${fileMtimeExpr('ekid_need_reboot_check')}); ` +
    'ekid_is_local_fs=0; ekid_path_is_local "$ekid_need_reboot_check" && ekid_is_local_fs=1; ' +
    'ekid_same_machine=0; [ -n "$ekid_lmid" ] && [ "$ekid_pb_mid" = "$ekid_lmid" ] && ekid_same_machine=1; ' +
    'if [ "$ekid_is_local_fs" = 1 ]; then ' +
    'case "$ekid_pm_mt:$ekid_bt" in [0-9]*:[0-9]*) [ "$ekid_pm_mt" -lt "$ekid_bt" ] && ekid_local_reboot=1 ;; esac; fi; ' +
    'if [ "$ekid_local_reboot" = 0 ]; then ' +
    `${dataRootOwnedCheck} ekid_ns_probe=$(ekid_ns_probe_fn); ` +
    `case "$ekid_ns_probe" in ${posixRelaunchProbeVerdictCases(args.host, fileMtimeExpr)} esac; fi;`
  const inData = (name: string): string => `"$ekid_ud/${name}"`
  return [
    `ekid_llock=${args.lockPath}; ekid_rfile=${args.readinessFile}; ekid_data_boot=${inData(`.ekid-launch-boot-${args.slotBootTag}`)}; ekid_devices_file=${inData(DEVICE_REGISTRY_FILENAME)};`,
    `ekid_host_inst_file=${inData(HOST_INSTALLATION_FILENAME)}; ekid_keypair_file=${inData(E2EE_KEYPAIR_FILENAME)}; ekid_meta_file=${inData(PRIMARY_RUNTIME_METADATA_FILE)}; ekid_inst_lock=${inData(EKID_LOCK_FILE_NAME)};`,
    // Define once so WSL direct-exec commands stay well under MAX_COMMAND_LINE_CHARS.
    // The answer is the probe's last non-empty line (a runtime may warn on stdout first); only a known answer is echoed.
    `ekid_ns_probe_fn() { ekid_npo=$( { ${args.crossNsProbe}; } | LC_ALL=C tr -d '\\r' | LC_ALL=C sed -n '/[^[:space:]]/h; \${x;p;}'); case "$ekid_npo" in ${EKID_PROBE_ANSWERS}) echo "$ekid_npo" ;; *) echo OTHER ;; esac; }; ekid_login_umask=$(umask); umask 077; ` +
      `ekid_rfile_ready() { [ -s "$ekid_rfile" ] || return 1; [ "$(head -c ${EKID_READINESS_MAX_BYTES + 1} "$ekid_rfile" 2>/dev/null | wc -c)" -le ${EKID_READINESS_MAX_BYTES} ] || return 2; head -c ${EKID_READINESS_MAX_BYTES} "$ekid_rfile" 2>/dev/null | grep -q '"epsilonkit_server_ready"'; };`,
    'ekid_jstr() { sed -n \'s/.*"\'"$1"\'"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' ${2:+"$2"} 2>/dev/null | head -n 1; }; ' +
      'ekid_legacy_data_owned() { ' +
      'ekid_rfile_ready || return 1; ' +
      `ekid_rdev=$(head -c ${EKID_READINESS_MAX_BYTES} "$ekid_rfile" 2>/dev/null | ekid_jstr deviceId); ` +
      '[ -n "$ekid_rdev" ] && grep -qF "\\"$ekid_rdev\\"" "$ekid_devices_file" 2>/dev/null && return 0; ' +
      `ekid_rcode=$(head -c ${EKID_READINESS_MAX_BYTES} "$ekid_rfile" 2>/dev/null | sed -n 's/.*"url"[[:space:]]*:[[:space:]]*"epsilonkit:\\/\\/pair?code=\\([^"&]*\\)".*/\\1/p' | head -n 1); ` +
      'if [ -n "$ekid_rcode" ]; then ' +
      'case $(( ${#ekid_rcode} % 4 )) in 2) ekid_rcode="$ekid_rcode==" ;; 3) ekid_rcode="$ekid_rcode=" ;; esac; ' +
      'ekid_rdec=$(printf "%s" "$ekid_rcode" | tr "_-" "/+" | { base64 -d 2>/dev/null || base64 -D 2>/dev/null; }); ' +
      'ekid_inst=$(ekid_jstr installationId "$ekid_host_inst_file"); [ -n "$ekid_inst" ] && case "$ekid_rdec" in *"\\"$ekid_inst\\""*) return 0 ;; esac; ' +
      'ekid_pk=$(ekid_jstr publicKeyB64 "$ekid_keypair_file"); [ -n "$ekid_pk" ] && case "$ekid_rdec" in *"\\"$ekid_pk\\""*) return 0 ;; esac; fi; ' +
      '{ [ -n "$ekid_rdev" ] || [ -n "$ekid_rcode" ]; } && return 1; ' +
      `if [ -e "$ekid_meta_file" ]; then ekid_rrt=$(head -c ${EKID_READINESS_MAX_BYTES} "$ekid_rfile" 2>/dev/null | ekid_jstr runtimeId); [ -n "$ekid_rrt" ] && grep -qF "\\"$ekid_rrt\\"" "$ekid_meta_file" 2>/dev/null; return $?; fi; ` +
      // Cleanly stopped legacy slot with pairing.available:false: boundEndpoint was already probed non-EpsilonKit/refused; require same local mount as slot.
      `${args.host.os === 'darwin' ? '' : '[ -n "$ekid_pm" ] && '}{ [ -z "$ekid_need_reboot_check" ] || [ "$ekid_need_reboot_check" = "$ekid_pm_file" ]; } && head -c ${EKID_READINESS_MAX_BYTES} "$ekid_rfile" 2>/dev/null | grep -q '"boundEndpoint"[[:space:]]*:[[:space:]]*"ws://' && ekid_path_is_local "$ekid_sd" && ekid_path_is_local "$ekid_ud" && ekid_sdev=$(stat ${devFlag} "$ekid_sd" 2>/dev/null) && ekid_udev=$(stat ${devFlag} "$ekid_ud" 2>/dev/null) && [ -n "$ekid_sdev" ] && [ "$ekid_sdev" = "$ekid_udev" ]; };`,
    // Require kernel reboot or verified same-PID-namespace identity before treating ekid.lock as dead on Linux.
    ...posixEndedPidNamespaceShellFunction(args.host),
    `ekid_inst_lock_dead() { ` +
      'ekid_lk_mid=$(ekid_jstr machineIdentity "$ekid_inst_lock"); ' +
      '{ [ -z "$ekid_lk_mid" ] || { [ -n "$ekid_lmid" ] && [ "$ekid_lk_mid" = "$ekid_lmid" ]; }; } || return 1; ' +
      `ekid_lkm=$(${fileMtimeExpr('ekid_inst_lock')}); ` +
      'case "$ekid_lkm:$ekid_bt" in [0-9]*:[0-9]*) [ "$ekid_lkm" -lt "$ekid_bt" ] && return 0 ;; esac; ' +
      `${
        args.host.os === 'darwin'
          ? 'ekid_lk_pid=$(sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' "$ekid_inst_lock" 2>/dev/null | head -n 1); case "$ekid_lk_pid" in "" | 0* | *[!0-9]* | ??????????*) return 1 ;; esac; ekid_pid_state "$ekid_lk_pid"; [ $? -eq 1 ]; };'
          : 'ekid_lk_bid=$(ekid_jstr bootId "$ekid_inst_lock"); ekid_cur_bid=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); [ -n "$ekid_lk_bid" ] && [ -n "$ekid_cur_bid" ] && [ "$ekid_lk_bid" != "$ekid_cur_bid" ] && return 0; ' +
            'ekid_lk_pns=$(ekid_jstr linuxPidNs "$ekid_inst_lock"); if [ -n "$ekid_lk_pns" ]; then [ -n "$ekid_pns" ] || return 1; if [ "$ekid_lk_pns" != "$ekid_pns" ]; then [ -n "$ekid_lk_bid" ] && [ "$ekid_lk_bid" = "$ekid_cur_bid" ] && [ -n "$ekid_lk_mid" ] && [ -n "$ekid_lmid" ] && ekid_pns_ended "$ekid_lk_pns"; return $?; fi; else ekid_lk_host=$(ekid_jstr host "$ekid_inst_lock"); { [ -z "$ekid_lk_host" ] || [ "$ekid_lk_host" = "$ekid_lnode" ]; } || return 1; case "$ekid_lkm" in [0-9]*) [ "$(($(date +%s) - ekid_lkm))" -ge 300 ] || return 1 ;; *) return 1 ;; esac; fi; ' +
            'ekid_lk_pid=$(sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' "$ekid_inst_lock" 2>/dev/null | head -n 1); case "$ekid_lk_pid" in "" | 0* | *[!0-9]* | ??????????*) return 1 ;; esac; ' +
            'ekid_lk_st=$(ekid_jstr linuxStartTicks "$ekid_inst_lock"); case "$ekid_lk_st" in *[!0-9]*) ekid_lk_st= ;; esac; ekid_pid_state "$ekid_lk_pid"; ekid_lks=$?; [ "$ekid_lks" -eq 1 ] && return 0; [ "$ekid_lks" -eq 0 ] && [ -n "$ekid_lk_st" ] && { ekid_lk_cs=$(ekid_pstart "$ekid_lk_pid" 2>/dev/null); [ -n "$ekid_lk_cs" ] && [ "$ekid_lk_cs" != "$ekid_lk_st" ]; }; };'
      }`,
    posixProcessAliveShellFunction(),
    // 0 live same-UID, 1 proven absent/zombie, 2 EPERM/unverifiable (foreign UID).
    `ekid_pid_state() { ekid_pe=$(LC_ALL=C kill -0 "$1" 2>&1) || { case "$ekid_pe" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 1;; *) return 2;; esac; }; ` +
      'ekid_st=$(ps -o stat= -p "$1" 2>/dev/null) && [ -n "$ekid_st" ] || ekid_st=$(cat "/proc/$1/stat" 2>/dev/null) && ekid_st=${ekid_st##*") "}; ' +
      'case "$ekid_st" in Z*) return 1;; esac; return 0; };',
    posixProcessArgsShellFunction(),
    `ekid_launcher=${args.launcher}; ekid_server=${args.server}; ekid_standalone=${args.standalone};${args.legacyNodePath !== undefined ? ` ekid_legacy_rt=${quotePosixShell(args.legacyNodePath)};` : ''}`,
    posixSlotServerArgsMatchShellFunction(),
    'ekid_matches_slot() { { [ "$1" = "$$" ] || [ "$1" = "$PPID" ]; } && return 1; ' +
      'ekid_ma=$(ekid_args "$1") || return 1; ekid_matches_args "$ekid_ma"; };',
    posixSlotLivePidShellFunction(),
    // Single universal POSIX mutex (mkdir + host/boot/PID-scoped owner file + start-time identity + rmdir; no unmatched globs for zsh NOMATCH).
    'ekid_lock_claim() { ekid_oc=$(ls -1 "$1" 2>/dev/null | grep -c "^owner\\."); [ "${ekid_oc:-0}" -eq 1 ] && [ -e "$1/$ekid_ofile" ]; }; ' +
      'ekid_pstart() { if ekid_ps=$(cat "/proc/$1/stat" 2>/dev/null); then printf "%s\\n" "${ekid_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ ekid_p20 _ && printf "%s" "$ekid_p20"; }; else TZ=UTC LC_ALL=C ps -o lstart= -p "$1" 2>/dev/null; fi; }; ' +
      `ekid_guard_abort() { printf "%s\\n%s=%s\\n" ${EKID_LAUNCH_BLOCKED_MARKER} ${EKID_LAUNCH_BLOCKED_REASON_KEY} "$1"; exit 1; }; ${posixLaunchMutexOwnerGoneFunction(args.host, fileMtimeExpr)} ekid_owner_here() { [ -n "$ekid_lboot" ] && { [ "$1" = "$ekid_lboot" ] || { [ -n "$ekid_pns" ] && [ "\${1%:*}" = "\${ekid_lboot%:*}" ] && [ "\${1#*/}" = "$ekid_pns" ]; }; }; }; ekid_fin_boot() { [ -n "$ekid_lboot" ] && [ "$ekid_flk" = flock ] || return 0; ekid_pbt="$ekid_pid-boot.tmp.$$"; printf "%s\\n%s\\n" "$ekid_lboot" "$ekid_lmid" > "$ekid_pbt" 2>/dev/null && command mv -f "$ekid_pbt" "$ekid_pid-boot" 2>/dev/null || { rm -f "$ekid_pbt" 2>/dev/null; return 1; }; }; ` +
      'ekid_wstep() { sleep 0.05 2>/dev/null || sleep 1; }; ' +
      `${posixLaunchBootIdentityAssignment(args.host)} ${bootTimeAssignment} ${machineIdAssignment} ${localPathCheckFn} ` +
      'ekid_lnode=$(uname -n 2>/dev/null || :); ekid_lid=${ekid_lmid:-$ekid_lnode}; ekid_self_start=$(ekid_pstart "$$" 2>/dev/null || :); ' +
      'ekid_otag=$(printf "%s" "${ekid_lid:-local}_${ekid_lboot:-noboot}" | tr -c "A-Za-z0-9_-" "_"); ekid_ofile="owner.${ekid_otag}.$$"; ' +
      'ekid_ldir="$ekid_llock.d"; ekid_ltmp="$ekid_llock.tmp.${ekid_otag}.$$"; ekid_ticket=; ekid_spid=; ekid_dbt=; ekid_pbt=; ekid_dbb=; ekid_lheld=0; ekid_flk=; ' +
      'trap \'rm -f "$ekid_ltmp" ${ekid_dbt:+"$ekid_dbt"} ${ekid_pbt:+"$ekid_pbt"} ${ekid_dbb:+"$ekid_dbb"} ${ekid_ticket:+"$ekid_ticket"} ${ekid_spid:+"$ekid_spid" "$ekid_spid.tmp"} 2>/dev/null; if [ "$ekid_lheld" = 1 ]; then rm -f "$ekid_ldir/$ekid_ofile" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi; exec 9>&- 2>/dev/null\' EXIT; ' +
      "trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM; " +
      `ekid_lend=$(($(date +%s) + 11)); ${flockAcquire}` +
      'ekid_lempty=0; while :; do ' +
      'if mkdir "$ekid_ldir" 2>/dev/null; then ' +
      'if printf "%s\\n%s\\n%s\\n%s\\n" "$ekid_lboot" "$ekid_self_start" "$ekid_lid" "$ekid_flk" > "$ekid_ltmp" 2>/dev/null && { ln "$ekid_ltmp" "$ekid_ldir/$ekid_ofile" 2>/dev/null || { [ ! -e "$ekid_ldir/$ekid_ofile" ] && command mv "$ekid_ltmp" "$ekid_ldir/$ekid_ofile" 2>/dev/null; }; }; then ' +
      'rm -f "$ekid_ltmp" 2>/dev/null; ' +
      'if ekid_lock_claim "$ekid_ldir"; then ekid_lheld=1; break; fi; ' +
      'rm -f "$ekid_ldir/$ekid_ofile" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; ' +
      'else rm -f "$ekid_ltmp" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi; ' +
      'else ekid_seen=0; ekid_owners=$(ls -1 "$ekid_ldir" 2>/dev/null | grep "^owner\\."); ' +
      'if [ -n "$ekid_owners" ]; then ekid_seen=1; ekid_lempty=0; ' +
      'printf "%s\\n" "$ekid_owners" | while IFS= read -r ekid_on; do ekid_of="$ekid_ldir/$ekid_on"; [ -e "$ekid_of" ] || continue; ' +
      'ekid_lp=${ekid_on##*.}; ' +
      'ekid_oh=$(head -n 1 "$ekid_of" 2>/dev/null); ekid_os=$(sed -n "2p" "$ekid_of" 2>/dev/null); ekid_omid=$(sed -n "3p" "$ekid_of" 2>/dev/null); ekid_oflk=$(sed -n "4p" "$ekid_of" 2>/dev/null); ' +
      'case "$ekid_lp" in "" | 0* | *[!0-9]* | ??????????* ) ;; * ) ' +
      'ekid_reclaim=0; ekid_owner_gone && ekid_reclaim=1; ' +
      'if [ "$ekid_reclaim" = 1 ]; then rm -f "$ekid_of" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi;; esac; done; fi; ' +
      'if [ "$ekid_seen" = 0 ] && [ -d "$ekid_ldir" ]; then ' +
      'ekid_lempty=$((ekid_lempty + 1)); [ "$ekid_lempty" -ge 5 ] && { rmdir "$ekid_ldir" 2>/dev/null; ekid_lempty=0; }; fi; fi; ' +
      '[ "$(date +%s)" -ge "$ekid_lend" ] && ekid_guard_abort M2; ' +
      'ekid_wstep; done;',
    // Never replace markers from another host or isolated PID namespace; verify boot+PID-ns identity independently of hostname.
    `ekid_pm_file="$ekid_pid${EKID_PID_MACHINE_FILENAME.slice(EKID_PID_FILENAME.length)}";`,
    'ekid_pm_boot_file="$ekid_pid-boot";',
    'ekid_pb=$(head -n 1 "$ekid_pm_boot_file" 2>/dev/null); ekid_pb_mid=$(sed -n "2p" "$ekid_pm_boot_file" 2>/dev/null); ekid_pb_st=$(sed -n "3p" "$ekid_pm_boot_file" 2>/dev/null); ekid_pm=$(cat "$ekid_pm_file" 2>/dev/null); ' +
      'ekid_need_reboot_check=; ' +
      'if [ -n "$ekid_pb" ]; then ' +
      'ekid_same_boot=0; ' +
      'if [ -n "$ekid_lboot" ] && { [ "$ekid_pb" = "$ekid_lboot" ] || { [ -n "$ekid_pns" ] && case "$ekid_pb" in */*) [ "${ekid_pb%:*}" = "${ekid_lboot%:*}" ] && [ "${ekid_pb##*/}" = "$ekid_pns" ] ;; *) false ;; esac; }; }; then ekid_same_boot=1; fi; ' +
      'if [ "$ekid_same_boot" != 1 ] || { [ -n "$ekid_pb_mid" ] && [ -n "$ekid_lmid" ] && [ "$ekid_pb_mid" != "$ekid_lmid" ]; }; then ekid_need_reboot_check=$ekid_pm_boot_file; fi; ' +
      `elif [ -n "$ekid_pm" ]; then ekid_here=$(${EKID_LAUNCH_MACHINE_COMMAND} 2>/dev/null); ` +
      '[ "$ekid_pm" != "$ekid_here" ] && ekid_need_reboot_check=$ekid_pm_file; fi; ' +
      'if [ -n "$ekid_need_reboot_check" ]; then ' +
      `ekid_local_reboot=0; ${localRebootCheck} ` +
      '[ "$ekid_local_reboot" = 1 ] || ekid_guard_abort "F:$ekid_ns_probe:$ekid_is_local_fs$ekid_data_root_owned"; fi;',
    `ekid_cur_pid=$(cat ${args.pidFile} 2>/dev/null);`,
    'case "$ekid_cur_pid" in "" | 0* | *[!0-9]* | ??????????* ) ;; ' +
      '* ) if [ "$ekid_cur_pid" != "$$" ] && [ "$ekid_cur_pid" != "$PPID" ]; then ' +
      'ekid_pid_state "$ekid_cur_pid"; ekid_cps=$?; ' +
      'if [ "$ekid_cps" -eq 0 ]; then ' +
      'if ekid_cur_ma=$(ekid_args "$ekid_cur_pid"); then ' +
      `if ekid_matches_args "$ekid_cur_ma"; then printf "%s\\n%s\\n" ${EKID_LAUNCH_REUSED_MARKER} "$ekid_cur_pid"; exit 0; fi; ` +
      'elif ekid_alive "$ekid_cur_pid"; then ekid_guard_abort P1; fi; ' +
      'elif [ "$ekid_cps" -eq 2 ]; then ' +
      'if ! ekid_cur_ma=$(ekid_args "$ekid_cur_pid") || ekid_matches_args "$ekid_cur_ma"; then ekid_guard_abort P2; fi; fi; fi;; esac;',
    'ekid_slot_live_pid; ekid_scan_st=$?;',
    // Defer .ekid-pid repair until the caller validates runtime metadata ownership so stale readiness is never promoted to LIVE.
    `if [ "$ekid_scan_st" -eq 0 ] && [ -n "$ekid_live_pid" ]; then printf "%s\\n%s\\n" ${EKID_LAUNCH_REUSED_MARKER} "$ekid_live_pid"; exit 0; fi;`,
    'case "$ekid_scan_st" in 2) ekid_guard_abort S1 ;; 3) ekid_guard_abort S2 ;; esac;',
    // Unmarked slots, legacy .ekid-pid-machine, or Linux hosts without PID-ns ID lack namespace identity; probe the data root before replacing markers.
    'if { [ -z "$ekid_pb" ] || { [ -r /proc/self/cmdline ] && [ -z "$ekid_pns" ]; }; } && [ -z "$ekid_need_reboot_check" ]; then ' +
      'ekid_leg_probe=$(ekid_ns_probe_fn); ' +
      'case "$ekid_leg_probe" in CLEAN | REFUSED | MISSING_SOCK) ' +
      'ekid_rfile_ready; case $? in 0) ekid_legacy_data_owned || ekid_guard_abort U1 ;; 2) ekid_guard_abort U2 ;; esac; ' +
      'if [ "$ekid_leg_probe" = REFUSED ]; then { ekid_path_is_local "$ekid_meta_file" && { [ ! -e "$ekid_inst_lock" ] || { ekid_path_is_local "$ekid_inst_lock" && ekid_inst_lock_dead; }; }; } || ekid_guard_abort U:REFUSED; fi; ' +
      'if [ "$ekid_leg_probe" = MISSING_SOCK ]; then { [ -e "$ekid_inst_lock" ] && ekid_path_is_local "$ekid_inst_lock" && ekid_inst_lock_dead; } || ekid_guard_abort U:MISSING_SOCK; fi ;; ' +
      'BAD_META) ekid_rfile_ready; case $? in 0) ekid_legacy_data_owned || ekid_guard_abort U1 ;; 2) ekid_guard_abort U2 ;; esac; ekid_leg_ok=0; ekid_leg_lk=; ' +
      `if [ -e "$ekid_inst_lock" ]; then if ekid_path_is_local "$ekid_inst_lock"; then ekid_leg_lk=1; ekid_lkm=$(${fileMtimeExpr('ekid_inst_lock')}); case "$ekid_lkm" in [0-9]*) [ "$(($(date +%s) - ekid_lkm))" -gt 30 ] && ekid_inst_lock_dead && ekid_leg_ok=1 ;; esac; fi; ` +
      `elif [ -e "$ekid_meta_file" ] && ekid_path_is_local "$ekid_meta_file"; then ekid_mm=$(${fileMtimeExpr('ekid_meta_file')}); case "$ekid_mm:$ekid_bt" in [0-9]*:[0-9]*) [ "$ekid_mm" -lt "$ekid_bt" ] && ekid_leg_ok=1 ;; esac; fi; [ "$ekid_leg_ok" = 1 ] || { [ -z "$ekid_leg_lk" ] || ekid_guard_abort U:BAD_META:LOCK; ekid_guard_abort U:BAD_META; } ;; ` +
      '*) ekid_guard_abort "U:$ekid_leg_probe" ;; esac; fi;'
  ]
}

/** Hold the launch lock until the launched PID has exec'd into the server (or exited); only abort proven hung wrappers. */
export function posixWaitForSlotExecCommand(pidExpr: string): string {
  return (
    'ekid_eend=$(($(date +%s) + 10)); ' +
    `while [ "$(date +%s)" -lt "$ekid_eend" ] && ekid_alive ${pidExpr} && ! ekid_matches_slot ${pidExpr}; do ekid_wstep; done; ` +
    `if ekid_matches_slot ${pidExpr}; then :; ` +
    `elif ! ekid_alive ${pidExpr}; then [ ! -e "$ekid_inst_lock" ] && [ ! -e "$ekid_meta_file" ] && [ ! -s "$ekid_rfile" ] && rm -f "$ekid_pid-boot" "$ekid_data_boot" 2>/dev/null || :; ` +
    `else ekid_ea=$(ekid_args ${pidExpr} 2>/dev/null); ` +
    'while :; do case "$ekid_ea" in " "* | "\t"*) ekid_ea=${ekid_ea#?} ;; *) break ;; esac; done; ' +
    'case "$ekid_ea" in sh\\ * | */sh\\ * | bash\\ * | */bash\\ * | dash\\ * | */dash\\ * | zsh\\ * | */zsh\\ * | ash\\ * | */ash\\ * | ksh\\ * | */ksh\\ *) ' +
    `case "$ekid_ea" in *"ekid_matches_slot()"* | *"ekid-launch"*) kill ${pidExpr} 2>/dev/null || :; rm -f "$ekid_pid" 2>/dev/null || :;; esac;; esac; ` +
    'exit 1; fi;'
  )
}
