import {
  isEpsilonKitSessionId,
  type EpsilonKitSessionId
} from '../../../../../shared/agent-session/identity/epsilonkit-session-address'
import {
  clearedInto,
  readAgentSessionRecordStore,
  type AgentSessionRecordReader
} from './structured-session-lineage'

type ClearLineageReader = Pick<
  AgentSessionRecordReader,
  'listRecords' | 'lineageRevision' | 'listClearedFrom' | 'latestClearedFrom'
>

/** Address by the /clear root to preserve Runs and mail; without records, retain the supplied id. */
export function canonicalEpsilonKitSessionId(
  epsilonkitSessionId: EpsilonKitSessionId,
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): EpsilonKitSessionId {
  return createCanonicalEpsilonKitSessionResolver(store)(epsilonkitSessionId)
}

/** A chat row's EpsilonKit session ID: its conversation's /clear root, from one lineage index. */
export function createChatEpsilonKitSessionIdResolver(
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): (sessionId: string) => string {
  const root = createCanonicalEpsilonKitSessionResolver(store)
  return (sessionId) => (isEpsilonKitSessionId(sessionId) ? root(sessionId) : sessionId)
}

/** Clear edges per lineage revision: mail checks ask per message, and must not rescan every record each time. */
const clearEdgesByRevision = new WeakMap<object, ReadonlyMap<string, string>>()

export function createCanonicalEpsilonKitSessionResolver(
  store: ClearLineageReader | null
): (id: EpsilonKitSessionId) => EpsilonKitSessionId {
  if (!store) {
    return (id) => id
  }
  if (store.latestClearedFrom) {
    return (id) =>
      canonicalEpsilonKitSessionFromPredecessor(
        id,
        (session) => store.latestClearedFrom!(session) ?? undefined
      )
  }
  if (store.listClearedFrom) {
    return (id) =>
      canonicalEpsilonKitSessionFromPredecessor(id, (session) =>
        store.listClearedFrom!(session).at(-1)
      )
  }
  const revision = store.lineageRevision?.()
  let clearedFrom = revision ? clearEdgesByRevision.get(revision) : undefined
  if (!clearedFrom) {
    const edges = new Map<string, string>()
    for (const record of store.listRecords()) {
      const next = clearedInto(record)
      if (next) {
        edges.set(next, record.sessionId)
      }
    }
    clearedFrom = edges
    if (revision) {
      clearEdgesByRevision.set(revision, edges)
    }
  }
  const edges = clearedFrom
  return (id) => canonicalEpsilonKitSessionFromEdges(id, edges)
}

export function canonicalEpsilonKitSessionFromEdges(
  epsilonkitSessionId: EpsilonKitSessionId,
  clearedFrom: ReadonlyMap<string, string>
): EpsilonKitSessionId {
  return canonicalEpsilonKitSessionFromPredecessor(epsilonkitSessionId, (id) => clearedFrom.get(id))
}

function canonicalEpsilonKitSessionFromPredecessor(
  epsilonkitSessionId: EpsilonKitSessionId,
  predecessor: (id: string) => string | undefined
): EpsilonKitSessionId {
  // The visited set bounds corrupt chains; valid clear lineage is acyclic.
  let root: string = epsilonkitSessionId
  const earlier = new Set([root])
  let prior = predecessor(root)
  while (prior && !earlier.has(prior)) {
    earlier.add(prior)
    root = prior
    prior = predecessor(root)
  }
  // Record ids are minted as EpsilonKit session ids; one that is not cannot name the conversation.
  return isEpsilonKitSessionId(root) ? root : epsilonkitSessionId
}
