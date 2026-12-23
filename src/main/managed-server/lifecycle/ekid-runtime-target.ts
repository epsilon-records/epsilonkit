import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { resolveEkidDeploymentTargetFacts } from '../install/ekid-deployment-target'
import { EkidHostUnsupportedError } from '../../ekid/diagnostics/ekid-host-unavailable'
import type { EkidHostTransport } from '../install/ekid-host-transport'
import { pinnedRuntimeTargetForHost } from '../install/pinned-runtime-host-target'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Lets a caller that knows the host kind add its own fix; the message is the one SSH shows. */
export class EkidHostGlibcUnsupportedError extends EkidHostUnsupportedError {
  constructor(target: string, glibc: string) {
    super(`No EpsilonKit runtime supports ${target} with glibc ${glibc}.`)
  }
}

export async function resolveEkidRuntimeTarget(options: {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  exec?: (command: string) => Promise<string>
}): Promise<NodeRuntimeTarget> {
  const facts = await resolveEkidDeploymentTargetFacts(options)
  const target = pinnedRuntimeTargetForHost(facts)
  if (!target) {
    const glibc = facts.glibc ? `${facts.glibc.major}.${facts.glibc.minor}` : 'unknown'
    throw new EkidHostGlibcUnsupportedError(facts.target, glibc)
  }
  return target
}
