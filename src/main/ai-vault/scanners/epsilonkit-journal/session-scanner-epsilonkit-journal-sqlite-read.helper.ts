import type SyncDatabase from '../../../sqlite/sync-database'
import { asRecord } from '../../parsing/session-record-fields'

export const CONTEXT_CLEAR_FLOOR_SQL =
  'SELECT MAX(sequence) AS sequence FROM journal_items WHERE session_id = ? AND epoch = ? AND hidden = 0 AND context_clear = 1'

export function latestContextClearSequence(
  db: SyncDatabase,
  sessionId: string,
  epoch: string
): number | null {
  const seq = asRecord(db.prepare(CONTEXT_CLEAR_FLOOR_SQL).get(sessionId, epoch))?.sequence
  return typeof seq === 'number' ? seq : null
}
