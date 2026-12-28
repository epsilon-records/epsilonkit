import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { formatUiNarrowDurationFromSeconds } from '@/i18n/relative-time-format'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { formatNativeChatDuration } from '../../../../../../../shared/native-chat/transcript/turns/native-chat-duration'
import {
  workerElapsedMs,
  workerQuietMs,
  workerRemaining
} from '../../../../../../../shared/orchestration/dock/worker-dock-progress'
import type { WorkerDockEntry } from '../../../../../../../shared/orchestration/dock/worker-dock'

/** Time since the worker started, ticking while the row is on screen. */
export function WorkerDockElapsed({
  id,
  row,
  visible
}: {
  id: string
  row: WorkerDockEntry
  visible: boolean
}) {
  const t = useTranslate()
  const label = useNowSnapshot(
    1_000,
    (now) => {
      const elapsed = workerElapsedMs(row, now)
      return elapsed === null ? '' : formatNativeChatDuration(elapsed / 1000, t)
    },
    visible
  )
  return label ? (
    <span id={id} className="tabular-nums">
      {label}
    </span>
  ) : null
}

function progressFacts(row: WorkerDockEntry, now: number, t: Translate, locale: string): string {
  const short = (ms: number) => formatUiNarrowDurationFromSeconds(Math.round(ms / 1000), locale)
  const remaining = workerRemaining(row, now)
  const quiet = workerQuietMs(row, now)
  const facts: string[] = []
  if (remaining?.kind === 'range') {
    const [low, high] = [short(remaining.lowMs), short(remaining.highMs)]
    facts.push(
      low === high
        ? t('components.native-chat.workerDock.remainingAbout', 'Usually about {{time}} left', {
            time: high
          })
        : t('components.native-chat.workerDock.remainingRange', 'Usually {{low}}–{{high}} left', {
            low,
            high
          })
    )
  } else if (remaining?.kind === 'longer-than-usual') {
    facts.push(t('components.native-chat.workerDock.remainingLonger', 'Longer than most runs'))
  } else if (remaining) {
    facts.push(t('components.native-chat.workerDock.remainingUnknown', 'No time estimate yet'))
  }
  if (quiet !== null) {
    facts.push(
      t('components.native-chat.workerDock.quiet', 'No new step for {{time}}', {
        time: short(quiet)
      })
    )
  }
  return facts.join(' · ')
}

/** Usual time left and how long it has been quiet; nothing for a worker that waits or ended. */
export function WorkerDockTimeLeft({
  id,
  row,
  visible
}: {
  id: string
  row: WorkerDockEntry
  visible: boolean
}) {
  const t = useTranslate()
  const locale = useIntlLocale()
  const facts = useNowSnapshot(30_000, (now) => progressFacts(row, now, t, locale), visible)
  return facts ? (
    <span
      id={id}
      data-worker-dock-time-left=""
      className="block truncate text-2xs tabular-nums text-muted-foreground"
    >
      {facts}
    </span>
  ) : null
}
