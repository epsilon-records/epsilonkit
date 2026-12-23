import { translate } from '@/i18n/i18n'
import {
  NATIVE_CHAT_ORCA_STOP_COPY as COPY,
  type NativeChatEpsilonKitStopCopyId,
  type NativeChatEpsilonKitStopSay
} from '../../../../../../shared/native-chat/transcript/continuation/native-chat-epsilonkit-stop-words'

const PIECES: Record<NativeChatEpsilonKitStopCopyId, (machine: string | undefined) => string> = {
  update: (machine) =>
    translate('components.native-chat.notices.epsilonkitStopUpdate', COPY.update, { machine }),
  quit: (machine) =>
    translate('components.native-chat.notices.epsilonkitStopQuit', COPY.quit, { machine }),
  crash: (machine) =>
    translate('components.native-chat.notices.epsilonkitStopCrash', COPY.crash, { machine }),
  reboot: (machine) =>
    translate('components.native-chat.notices.epsilonkitStopReboot', COPY.reboot, { machine }),
  rebootUnnamed: () =>
    translate('components.native-chat.notices.epsilonkitStopRebootUnnamed', COPY.rebootUnnamed),
  remote: (machine) =>
    translate('components.native-chat.notices.epsilonkitStopRemote', COPY.remote, { machine }),
  canContinue: () =>
    translate('components.native-chat.notices.epsilonkitStopCanContinue', COPY.canContinue),
  unnamedServer: () =>
    translate('components.native-chat.notices.epsilonkitStopUnnamedServer', COPY.unnamedServer)
}

export const sayNativeChatEpsilonKitStopTranslated: NativeChatEpsilonKitStopSay = (id, machine) =>
  PIECES[id](machine)
