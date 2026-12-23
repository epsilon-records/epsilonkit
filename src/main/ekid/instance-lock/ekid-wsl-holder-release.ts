/**
 * Lets a WSL distro stop once its ekid idle-stops with nothing left to keep (R40). The desktop's
 * holder keeps the distro up; it reads this request and ends after ekid's pid exits.
 */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { EKID_WSL_HOLDER_RELEASE_FILENAME } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-idle-exit'
import { writeSecureFile } from '../../../shared/secure-storage/secure-file'
import { EKID_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-server-launch-env'
import type { EkidDaemonRetirement } from '../daemon/ekid-daemon-retirement'

export function ekidWslHolderReleasePath(userDataPath: string): string {
  return join(userDataPath, EKID_WSL_HOLDER_RELEASE_FILENAME)
}

/**
 * Only a WSL-host launch has a holder, and only a daemon that proved itself empty and left shows
 * no terminal would die with the distro. Why the launch marker: a setsid'd ekid may lack WSL_DISTRO_NAME.
 */
export function idleStopMayReleaseWslHolder(
  env: NodeJS.ProcessEnv,
  daemon: EkidDaemonRetirement
): boolean {
  return env[EKID_WSL_HOST_ENV] === '1' && daemon.retirement === 'retired'
}

export function requestEkidWslHolderRelease(userDataPath: string, pid = process.pid): void {
  writeSecureFile(ekidWslHolderReleasePath(userDataPath), `${pid}\n`)
}

/**
 * A starting ekid may be given work, so any earlier request no longer stands. WSL-host launches
 * only; never throws, so a locked or unwritable data root cannot fail a start or a stop.
 */
export function withdrawEkidWslHolderRelease(
  userDataPath: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (env[EKID_WSL_HOST_ENV] !== '1') {
    return
  }
  try {
    rmSync(ekidWslHolderReleasePath(userDataPath), { force: true })
  } catch (error) {
    console.error('[ekid] could not withdraw the WSL holder release request:', error)
  }
}
