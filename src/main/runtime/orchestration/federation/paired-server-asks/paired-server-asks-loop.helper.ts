import type { OrchestrationDb } from '../../db/orchestration-db'
import type { PairedServerAsks } from './paired-server-asks-pull'

export type PairedServerAsksHolder = {
  db: OrchestrationDb
  forceOnce?: boolean
  asks?: PairedServerAsks | null
  /** The pairing and server answer the current asks were built from. */
  asksFrom?: string
  /** Read the server's status afresh before the next pull: it recovered, or an announce came. */
  asksStale?: boolean
}
