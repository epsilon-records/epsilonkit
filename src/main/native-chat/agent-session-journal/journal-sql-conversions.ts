import type { JournalSqlConversions } from './journal-sql-conversions.helper'
export { JournalSqlConversions } from './journal-sql-conversions.helper'

/** What idle maintenance drives: conversions, and the storage backoff that pauses them. */
export type JournalBackgroundConversions = Pick<
  JournalSqlConversions,
  | 'ensure'
  | 'rememberListedHead'
  | 'compareLegacyChats'
  | 'deferred'
  | 'resumed'
  | 'passCompleted'
  | 'deferPass'
>

/** One lock per chat, shared by background work and opens; promotion wakes a paused conversion. */
