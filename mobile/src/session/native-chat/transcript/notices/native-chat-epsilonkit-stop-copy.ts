import type { NativeChatEpsilonKitStopSay } from '../../../../../../src/shared/native-chat/transcript/continuation/native-chat-epsilonkit-stop-words'
import type { Translate } from '../../../../i18n/mobile-i18n'

export function nativeChatEpsilonKitStopSay(t: Translate): NativeChatEpsilonKitStopSay {
  return (id, machine) => {
    const copy = {
      update: () =>
        t(
          'chat.epsilonkitStop.update',
          'EpsilonKit on {{machine}} restarted for an update while this response was in progress.',
          { machine }
        ),
      quit: () =>
        t(
          'chat.epsilonkitStop.quit',
          'EpsilonKit on {{machine}} was closed while this response was in progress.',
          { machine }
        ),
      crash: () =>
        t(
          'chat.epsilonkitStop.crash',
          'EpsilonKit on {{machine}} stopped unexpectedly while this response was in progress.',
          { machine }
        ),
      reboot: () =>
        t(
          'chat.epsilonkitStop.reboot',
          '{{machine}} restarted while this response was in progress.',
          {
            machine
          }
        ),
      rebootUnnamed: () =>
        t(
          'chat.epsilonkitStop.rebootUnnamed',
          'The remote server restarted while this response was in progress.'
        ),
      remote: () =>
        t(
          'chat.epsilonkitStop.remote',
          'EpsilonKit on {{machine}} stopped while this response was in progress.',
          { machine }
        ),
      canContinue: () =>
        t('chat.epsilonkitStop.canContinue', 'You can continue in this conversation.'),
      unnamedServer: () => t('chat.epsilonkitStop.unnamedServer', 'the remote server')
    }
    return copy[id]()
  }
}
