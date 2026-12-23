import type { AgentSessionEpsilonKitStopCause } from '../../../agent-session/lifecycle/stopping/agent-session-epsilonkit-stop'
import { joinSentences } from '../../../text/sentence-joining'

/** English pieces; desktop translates each with the same fallback, the phone keeps English. */
export const NATIVE_CHAT_ORCA_STOP_COPY = {
  update: 'EpsilonKit on {{machine}} restarted for an update while this response was in progress.',
  quit: 'EpsilonKit on {{machine}} was closed while this response was in progress.',
  crash: 'EpsilonKit on {{machine}} stopped unexpectedly while this response was in progress.',
  reboot: '{{machine}} restarted while this response was in progress.',
  rebootUnnamed: 'The remote server restarted while this response was in progress.',
  // A remote graceful stop is a server stop or a shared desktop's quit; "stopped" is true of both.
  remote: 'EpsilonKit on {{machine}} stopped while this response was in progress.',
  canContinue: 'You can continue in this conversation.',
  unnamedServer: 'the remote server'
} as const

export type NativeChatEpsilonKitStopCopyId = keyof typeof NATIVE_CHAT_ORCA_STOP_COPY
export type NativeChatEpsilonKitStopSay = (
  id: NativeChatEpsilonKitStopCopyId,
  machine?: string
) => string

export const sayNativeChatEpsilonKitStopEnglish: NativeChatEpsilonKitStopSay = (id, machine) =>
  machine === undefined
    ? NATIVE_CHAT_ORCA_STOP_COPY[id]
    : NATIVE_CHAT_ORCA_STOP_COPY[id].replace('{{machine}}', () => machine)

/** Base wording on host continuation support so the sentence stays stable as the button changes. */
export function nativeChatEpsilonKitStopRowText(
  cause: AgentSessionEpsilonKitStopCause,
  machine: string,
  options: { continueAvailable: boolean; remoteHost: boolean },
  say: NativeChatEpsilonKitStopSay = sayNativeChatEpsilonKitStopEnglish
): string {
  // The unnamed server's words fit after "EpsilonKit on", not at a sentence's start.
  const unnamedReboot = cause === 'reboot' && machine === say('unnamedServer')
  const stopped = unnamedReboot
    ? say('rebootUnnamed')
    : say(cause === 'quit' && options.remoteHost ? 'remote' : cause, machine)
  return options.continueAvailable ? stopped : joinSentences([stopped, say('canContinue')])
}
