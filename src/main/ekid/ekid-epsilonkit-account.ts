import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { botAccountSwitchBlocker } from '../bots/bot-account-switch-blocker'
import { EpsilonKitAccountService } from '../epsilonkit-profiles/epsilonkit-account-service'
import { flushUnsavedCloudSessions } from '../epsilonkit-profiles/cloud-session/profile-cloud-session-owner'
import {
  installEpsilonKitServerSignIn,
  EpsilonKitServerSignIn
} from '../epsilonkit-profiles/epsilonkit-server-sign-in'
import { GoogleConnect, installGoogleConnect } from '../google/google-connect'
import type { BotController } from '../bots/bot-controller'
import type { ConnectorCloud } from '../connector-cloud/connector-cloud'
import type { EkidRelay } from './ekid-relay'
import type { BackendServiceCleanup } from '../backend/service-composition'
import { ekidServedProfileId } from './ekid-served-profile'
import type * as EkidConnector from './ekid-connector'
import { scheduleTeamPolicyRefresh } from '../epsilonkit-profiles/cloud-auth/team-policy-refresh'

/** The daemon's relay host and its EpsilonKit account, which signs the relay in and out. */
export async function installEkidRelayAndAccount(
  runtime: Parameters<typeof installEkidEpsilonKitAccount>[0],
  registerCleanup: (cleanup: BackendServiceCleanup) => void
): Promise<EkidRelay> {
  const { createEkidRelay } = await import('./ekid-relay')
  const relay = createEkidRelay(registerCleanup)
  installEkidEpsilonKitAccount(runtime, relay, registerCleanup)
  return relay
}

/** The daemon's connector host, loaded on first use like its relay. */
export async function installEkidConnectorHost(
  ...args: Parameters<typeof EkidConnector.installEkidConnector>
): Promise<ReturnType<typeof EkidConnector.installEkidConnector>> {
  const { installEkidConnector } = await import('./ekid-connector')
  return installEkidConnector(...args)
}

/** ekid's EpsilonKit account: signed in only through a client that relays the code, never a browser here. */
export function installEkidEpsilonKitAccount(
  runtime: {
    bots: Pick<BotController, 'list'>
    serveEpsilonKitProfile: (profileId: string) => void
    getConnectorCloud: () => Pick<
      ConnectorCloud,
      'accountChanged' | 'signOutStarted' | 'signOutFinished' | 'signedIn'
    > | null
  },
  relay: Pick<EkidRelay, 'accountChanged' | 'signOutStarted'>,
  registerCleanup: (cleanup: BackendServiceCleanup) => void,
  /** The profile ekid serves, chosen at startup. */
  profileId = ekidServedProfileId()
): void {
  if (profileId) {
    runtime.serveEpsilonKitProfile(profileId)
  }
  const account = new EpsilonKitAccountService({
    openBrowser: async () => {
      throw new Error(
        'This server has no browser. Sign it in from a paired client or `eki auth login`.'
      )
    },
    accountBoundLinks: botAccountSwitchBlocker({
      bots: () => runtime.bots,
      profileId: () => profileId
    }),
    // A sign-out or switch on this server stops its relay and connector at once, as on the desktop.
    hooks: {
      onAuthMutation: () => {
        relay.accountChanged()
        runtime.getConnectorCloud()?.accountChanged()
      },
      onSignedIn: () => runtime.getConnectorCloud()?.signedIn(),
      onBeforeSignOut: () => {
        relay.signOutStarted()
        runtime.getConnectorCloud()?.signOutStarted()
      },
      onAfterSignOut: () => runtime.getConnectorCloud()?.signOutFinished()
    }
  })
  const server = new EpsilonKitServerSignIn({ account })
  installEpsilonKitServerSignIn(server)
  server.startDailyRefresh()
  registerCleanup(scheduleTeamPolicyRefresh(account))
  // A rotation saved only in memory would be replayed after restart and end the session family.
  getAppEnvironment().onWillQuit(flushUnsavedCloudSessions)
  registerCleanup(() => installEpsilonKitServerSignIn(null))
  // No browser here: Google sign-in prints its link and takes the pasted address, or a paired desktop's.
  installGoogleConnect(new GoogleConnect())
  registerCleanup(() => installGoogleConnect(null))
}
