import type { Automation } from '../../shared/automations/automation-definition'
import { formatLocalTime } from '../output/local-time'

export function formatOnce(automation: Automation): string {
  const by = automation.once?.by
  if (by === undefined) {
    return automation.bot
      ? `runs once, on an event or after 7 days if nothing came`
      : `runs once, only on an event (ends unrun 7 days after it was made)`
  }
  // A reminder: no event, so only its time starts it.
  return (automation.on ?? []).length === 0
    ? `runs once at ${formatLocalTime(by, true)}`
    : `runs once, on an event or at ${new Date(by).toISOString()}, whichever comes first`
}
