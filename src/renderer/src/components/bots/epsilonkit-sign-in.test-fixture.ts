// This window's EpsilonKit account, signed in or out, for tests and screenshots of what waits on sign-in.
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { EpsilonKitProfileAuthStatus } from '../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import type { NativeChatBotKickoffView } from '../native-chat/native-chat-bot-kickoff-view'

export const ORCA_CONNECTED: EpsilonKitProfileAuthStatus = {
  activeProfileId: 'p1',
  configured: true,
  state: 'connected',
  persistence: 'encrypted'
}
export const ORCA_SIGNED_OUT: EpsilonKitProfileAuthStatus = { ...ORCA_CONNECTED, state: 'local' }

/** Sign in as the browser would finish it: `before` runs, then the window is signed in. */
export function epsilonkitSignIn(
  before?: () => unknown
): AppState['connectCurrentEpsilonKitProfile'] {
  return async () => {
    await before?.()
    useAppStore.setState({ epsilonkitProfileAuthStatus: ORCA_CONNECTED })
    return { status: 'connected', auth: ORCA_CONNECTED, activeProfileId: 'p1', profiles: [] }
  }
}

/** A bot chat that takes every send. */
export function chatTakingSends(
  send: (text: string) => Promise<boolean>
): NativeChatBotKickoffView {
  return {
    live: false,
    send,
    sendBlockedReason: () => undefined,
    bot: null,
    sessionId: 'chat-1',
    firstScreen: null,
    firstKickoffId: null
  }
}
