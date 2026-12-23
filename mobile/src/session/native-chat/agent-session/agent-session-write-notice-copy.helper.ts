import type { AgentSessionWriteNoticeSentence } from '../../../../../src/shared/agent-session/failures/agent-session-write-notice-copy'
import { joinSentences } from '../../../../../src/shared/text/sentence-joining'
import type { Translate } from '../../../i18n/mobile-i18n'

export const HOST_UPDATE_SENTENCES: Partial<
  Record<AgentSessionWriteNoticeSentence, (t: Translate, update: string) => string>
> = {
  capacity: (t, update) =>
    joinSentences([
      t('session.writeNotice.requestLimit', 'EpsilonKit hit a request limit.'),
      update
    ]),
  unsupported: (_t, update) => update,
  updateEpsilonKitToKeepUsing: (_t, update) => update,
  updateEpsilonKitToOpenChat: (_t, update) => update
}
