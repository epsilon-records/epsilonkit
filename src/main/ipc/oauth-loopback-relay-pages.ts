import type { OauthLoopbackOutcome } from '../../shared/oauth-loopback-ipc'
import { translateMain } from '../i18n/main-i18n'
import { epsilonkitCallbackOutcome } from '../epsilonkit-profiles/cloud-auth/profile-cloud-callback-page'

export const oauthLoopbackOutcomeHtml = ({ ok, heading, line }: OauthLoopbackOutcome): string =>
  epsilonkitCallbackOutcome({
    ok,
    heading:
      heading ??
      (ok
        ? translateMain('bots.toolApp.signedIn', 'Signed in')
        : translateMain('auth.callback.couldNotSignIn', 'Couldn’t sign in')),
    line:
      line ??
      (ok
        ? translateMain(
            'auth.callback.closeTabReturnEpsilonKit',
            'You can close this tab and return to EpsilonKit.'
          )
        : translateMain('auth.callback.returnAndTryAgain', 'Return to EpsilonKit and try again.'))
  })

export const oauthLoopbackHoldPendingHtml = (): string =>
  epsilonkitCallbackOutcome({
    ok: null,
    heading: translateMain('auth.callback.finishingInEpsilonKit', 'Finishing in EpsilonKit'),
    line: translateMain(
      'auth.callback.checkInEpsilonKit',
      'Return to EpsilonKit to check whether sign-in completed.'
    )
  })

export const oauthLoopbackStrayMessage = (): string =>
  translateMain('auth.callback.nothingToFinish', 'Nothing to finish here. Return to EpsilonKit.')
