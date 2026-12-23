/** Plans an update past an incumbent ekid proven not running (#52171): only daemons can hold terminals then. */
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import {
  describeDaemonProtocols,
  ekidBuildCanAttachDaemon,
  type EkidDaemonProtocolFacts
} from './ekid-daemon-protocol-crossing'
import type { EkidUpdateDecision, EkidUpdateForce } from './ekid-update-plan'

export function planPastStoppedIncumbent(input: {
  census: EkidTerminalCensus
  candidateVersion: string
  candidateDaemonProtocol: EkidDaemonProtocolFacts
  hostDaemonProtocols?: readonly number[]
  force?: EkidUpdateForce
}): EkidUpdateDecision {
  const because = input.census.unansweredBecause ?? 'The current ekid is not running.'
  const daemons = input.hostDaemonProtocols
  if (daemons === undefined) {
    return {
      action: 'defer',
      code: 'ekid_update_terminal_census_unavailable',
      reason:
        `${because} EpsilonKit could not check whether a terminal daemon is still running, so this ` +
        'update cannot tell whether work is running on the host. Retry.'
    }
  }
  if (daemons.length === 0) {
    return {
      action: 'proceed',
      preservesLiveDaemon: false,
      notes: [
        'The current ekid is not running and no terminal daemon is running, so the update ' +
          'ends nothing.'
      ]
    }
  }
  const unattachable = daemons.filter(
    (protocol) => !ekidBuildCanAttachDaemon(input.candidateDaemonProtocol, protocol)
  )
  if (unattachable.length > 0) {
    return {
      action: 'defer',
      code: 'ekid_update_strands_live_terminals',
      reason:
        `${because} A terminal daemon on this host speaks ${describeDaemonProtocols(unattachable)}, ` +
        `which ekid ${input.candidateVersion} cannot attach to. Updating now would leave any ` +
        'terminals or kept chats it runs unreachable. Update when they have finished.'
    }
  }
  // Either force passes: with ekid stopped nothing runs in-process, and the kept daemon's terminals survive.
  if (!input.force) {
    return {
      action: 'defer',
      code: 'ekid_update_terminal_census_unavailable',
      forceable: true,
      reason:
        `${because} A terminal daemon is still running, and with ekid stopped nothing can ` +
        'count its terminals. Retry, or force the update: the daemon and its terminals are kept.'
    }
  }
  return {
    action: 'proceed',
    // The candidate can attach the daemon, so its uncounted terminals stay alive across the start.
    preservesLiveDaemon: true,
    notes: [
      'Forced while the current ekid is not running and a terminal daemon is. The daemon is ' +
        'kept, and the outgoing version directory stays pinned against GC.'
    ]
  }
}
