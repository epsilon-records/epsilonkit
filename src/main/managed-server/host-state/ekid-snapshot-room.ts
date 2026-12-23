/** Check snapshot room before stopping a serving incumbent (#30491). */
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import { execEkidRemoteOr } from '../install/ekid-remote-runtime-control'
import {
  EKID_STATE_SNAPSHOT_DIR,
  type EkidActivationRecord
} from '../activation/ekid-activation-record'
import {
  ekidSnapshotShortfallKb,
  ekidSnapshotShortfallMessage,
  ekidSnapshotSpaceCommand,
  parseEkidSnapshotSpace
} from './ekid-state-snapshot-space'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import type { EkidSlotOptions } from '../activation/ekid-recovery-slot'

export const EKID_SNAPSHOT_SPACE_INSUFFICIENT_CODE = 'ekid_snapshot_space_insufficient'

export function ekidSnapshotsRoot(options: Pick<EkidSlotOptions, 'host' | 'remoteHome'>): string {
  return joinRemotePath(
    options.host,
    ekidRemoteBaseDir(options.host, options.remoteHome),
    EKID_STATE_SNAPSHOT_DIR
  )
}

/** Unknown room proceeds to authoritative capture; return a refusal only for proven insufficient space. */
export async function ekidSnapshotRoomRefusal(
  options: EkidSlotOptions,
  record: EkidActivationRecord,
  fullVersion: string
): Promise<string | null> {
  const baseDir = ekidRemoteBaseDir(options.host, options.remoteHome)
  const command = ekidSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    ekidSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : []
  )
  if (!command) {
    return null
  }
  const space = parseEkidSnapshotSpace(await measureRoom(options, command))
  const shortfall = ekidSnapshotShortfallKb(space)
  return space && shortfall !== null
    ? ekidSnapshotShortfallMessage(space, shortfall, {
        userDataDir: options.userDataDir,
        baseDir,
        fullVersion,
        active: record.active
      })
    : null
}

async function measureRoom(options: EkidSlotOptions, command: string): Promise<string> {
  try {
    return await execEkidRemoteOr(options, command)
  } catch (error) {
    // Unconfirmed read-only cleanup leaves room unknown; capture decides, unless caller cancelled.
    if (isUnconfirmedSshCommandTermination(error) && !options.signal?.aborted) {
      return ''
    }
    throw error
  }
}
