import type { AgentJournalMessageItem } from '../../shared/agent-session/journal/agent-session-journal-types'

export const textMsg = (
  text: string,
  extra: Partial<AgentJournalMessageItem> = {}
): AgentJournalMessageItem => ({
  kind: 'message',
  role: 'user',
  blocks: [{ type: 'text', text }],
  ...extra
})
