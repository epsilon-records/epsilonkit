// Stage pinned Node and a content-addressed host script so Windows operations share verified bytes without replacing running clients' code.
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { ensureRemoteEkidNodeRuntime } from '../install/ekid-remote-node-runtime'
import {
  installEkidWindowsHostScript,
  ekidRemoteBaseDir
} from '../install/ekid-remote-windows-node'
import { materializeNodeRuntimeArchive } from '../../node-runtime/pinned-runtime-materializer'
import type { EkidHostTransport } from '../install/ekid-host-transport'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

export async function prepareWindowsEkidHost(options: {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  serverTarget: NodeRuntimeTarget
  signal?: AbortSignal
}): Promise<void> {
  const baseDir = ekidRemoteBaseDir(options.host, options.remoteHome)
  await ensureRemoteEkidNodeRuntime({
    conn: options.conn,
    host: options.host,
    // The runtime store is a sibling of slots; only this synthetic slot's parent is used.
    slotDir: joinRemotePath(options.host, baseDir, 'ekid-host'),
    target: options.serverTarget,
    archivePath: () =>
      materializeNodeRuntimeArchive(
        options.serverTarget,
        join(getAppEnvironment().getPath('userData'), 'ekid-artifacts'),
        { signal: options.signal }
      ),
    signal: options.signal
  })
  await installEkidWindowsHostScript(options, baseDir)
}
