import type { retainReadClaims } from './journal-legacy-adoption'
import type { Adoption } from './journal-legacy-adoption'
import type { JournalLegacyForcedCopy } from './journal-legacy-copies'

export type Pass = {
  /** Every chat in the original at the copy was given a revision here. */
  kept: boolean
  /** Chats that get a copy whatever their revision shows. */
  forced: ReadonlyMap<string, JournalLegacyForcedCopy>
  baselines: [string, string][]
  /** Converted chats with no revision to compare, for the background compare. */
  compares: [string, string][]
  claimOwners?: Pick<Adoption['claims'], 'has'>
  /** Claims the pass kept before adopting any chat, and each chat's claims missing beforehand. */
  claims?: ReturnType<typeof retainReadClaims>
}
