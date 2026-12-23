import { EKID_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_BUILD_HASH_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-build-identity'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { execEkidRemote, type EkidRemoteExecTarget } from './ekid-remote-runtime-control'
import { ekidWindowsSlotOpCommand } from './ekid-remote-windows-node'
import { remoteSha256Command } from './remote-sha256-command'
import { EKID_BUILD_HASH_MARKER as BUILD_HASH_MARKER } from '../host-state/ekid-windows-host-script'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export async function readRemoteEkidBuildHash(
  target: EkidRemoteExecTarget,
  remoteInstallDir: string
): Promise<string> {
  const output = await execEkidRemote(
    target,
    remoteEkidBuildHashCommand(target.host, remoteInstallDir)
  )
  const match = output.match(new RegExp(`${BUILD_HASH_MARKER}\\s+([a-fA-F0-9]{16})`, 'u'))
  if (!match?.[1]) {
    throw new Error('Could not verify the installed ekid build hash.')
  }
  return match[1].toLowerCase()
}

export function remoteEkidBuildHashCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return ekidWindowsSlotOpCommand(host, remoteInstallDir, 'build-hash', [
      joinRemotePath(host, remoteInstallDir, EKID_LAUNCHER_FILENAME)
    ])
  }
  const buildHashPath = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_BUILD_HASH_FILENAME)
  )
  const standalonePath = quotePosixShell(joinRemotePath(host, remoteInstallDir, 'ekid'))
  const path = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_LAUNCHER_FILENAME))
  // Prefer precomputed `.build-hash` for standalone Bun slots (avoids hashing a ~95 MB binary over SSH);
  // fall back to sha256sum/shasum on the launcher or standalone executable.
  return [
    `if [ -f ${standalonePath} ] && [ -r ${buildHashPath} ]; then`,
    `epsilonkit_hash=$(tr -d '\\r\\n' < ${buildHashPath});`,
    `case "$epsilonkit_hash" in [0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]) printf '%s %s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$epsilonkit_hash"; exit 0;; esac; fi;`,
    `if [ -f ${standalonePath} ] && [ -r ${standalonePath} ]; then epsilonkit_target=${standalonePath};`,
    `elif [ -f ${path} ] && [ -r ${path} ]; then epsilonkit_target=${path}; else exit 1; fi;`,
    `epsilonkit_hash=$(${remoteSha256Command('"$epsilonkit_target"')});`,
    `case "$epsilonkit_hash" in [0-9a-fA-F][0-9a-fA-F]*) printf '%s %.16s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$epsilonkit_hash";; esac`
  ].join(' ')
}
