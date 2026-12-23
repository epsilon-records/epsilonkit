import { errorMessage } from '../../../shared/errors/error-message'
import {
  EkidPreflightUnansweredError,
  preflightInstalledEkid
} from '../install/ekid-remote-preflight'

type EkidCandidatePreflightFailure = {
  // A failed preflight is remembered as host incompatibility; an unanswered one is retried next connect.
  code: 'ekid_candidate_preflight_failed' | 'ekid_candidate_preflight_unanswered'
  failure: string
}

/** Preflight before any stop; asked to, the candidate also names the daemon generations under the served data root. */
export async function preflightEkidCandidate(
  options: Omit<Parameters<typeof preflightInstalledEkid>[0], 'probeDaemonsUnder'> & {
    userDataDir: string
  },
  probeDaemons: boolean
): Promise<
  { hostDaemonProtocols: readonly number[] | undefined } | EkidCandidatePreflightFailure
> {
  try {
    const answer = await preflightInstalledEkid({
      ...options,
      ...(probeDaemons ? { probeDaemonsUnder: options.userDataDir } : {})
    })
    return { hostDaemonProtocols: answer.liveDaemonProtocols ?? undefined }
  } catch (error) {
    options.signal?.throwIfAborted()
    return {
      code:
        error instanceof EkidPreflightUnansweredError
          ? 'ekid_candidate_preflight_unanswered'
          : 'ekid_candidate_preflight_failed',
      failure: `Candidate profile preflight failed; the incumbent was not stopped: ${errorMessage(error)}`
    }
  }
}
