import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Seconds a lock with no endpoint metadata must have stood: a live ekid starting up publishes well within it. */
export const EKID_UNPUBLISHED_LOCK_MIN_AGE_SECONDS = 30

/** The data-root probe's known answers; the guard maps anything else to OTHER before it reaches stdout. */
export const EKID_PROBE_ANSWERS = 'CLEAN | REFUSED | MISSING_SOCK | BAD_META | BUSY | UNKNOWN'

/**
 * Case arms that set `ekid_local_reboot=1` when the data-root probe proves a slot whose PID marker
 * names another boot or PID namespace has no live owner. Any other answer keeps the guard closed.
 * MISSING_SOCK and BAD_META are what an ekid killed mid-start or mid-stop leaves (ekid.lock with
 * no or stale endpoint metadata). Like REFUSED they need that lock's holder proven dead, and the
 * lock must name its PID namespace so the holder is never looked up in ours by PID alone.
 */
export function posixRelaunchProbeVerdictCases(
  host: RemoteHostPlatform,
  fileMtimeExpr: (varName: string) => string
): string {
  const lockHolderDead = 'ekid_path_is_local "$ekid_inst_lock" && ekid_inst_lock_dead'
  const oldLock =
    `ekid_bm_mt=$(${fileMtimeExpr('ekid_inst_lock')}) && case "$ekid_bm_mt" in [0-9]*) ` +
    `[ "$(($(date +%s) - ekid_bm_mt))" -gt ${EKID_UNPUBLISHED_LOCK_MIN_AGE_SECONDS} ] ;; *) false ;; esac`
  // REFUSED also passes with no ekid.lock; the others need a named, dead holder (and BAD_META an old lock).
  const linuxOnly =
    host.os === 'darwin'
      ? ''
      : 'REFUSED | MISSING_SOCK | BAD_META) [ "$ekid_is_local_fs" = 1 ] && [ "$ekid_data_root_owned" = 1 ] && ' +
        `if [ -e "$ekid_inst_lock" ]; then ${lockHolderDead} && { [ "$ekid_ns_probe" = REFUSED ] || { [ -n "$(ekid_jstr linuxPidNs "$ekid_inst_lock")" ] && ` +
        `{ [ "$ekid_ns_probe" = MISSING_SOCK ] || { ${oldLock}; }; }; }; }; else [ "$ekid_ns_probe" = REFUSED ]; fi && ekid_local_reboot=1 ;; `
  const clean =
    'CLEAN) [ "$ekid_data_root_owned" = 1 ] && { ekid_rfile_ready || { [ "$ekid_flk" = flock ] && [ "$ekid_is_local_fs" = 1 ] && [ -n "$ekid_lboot" ] && [ "${ekid_pb%:*}" = "${ekid_lboot%:*}" ] && { [ "$ekid_pb_st" = pre:flock ] || case "$ekid_pm_mt" in [0-9]*) [ "$(($(date +%s) - ekid_pm_mt))" -ge 300 ] ;; *) false ;; esac; }; }; } && ekid_local_reboot=1 ;;'
  return `${linuxOnly}${clean}`
}
