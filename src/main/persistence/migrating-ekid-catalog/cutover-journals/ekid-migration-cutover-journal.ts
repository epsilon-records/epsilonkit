/** Persist journals in owner-only profile sidecars: older profile schemas drop unknown fields but retain fences, so an in-profile journal could vanish on downgrade. Unreadable journals fail closed. */
import {
  MAX_EKID_MIGRATION_SOURCE_CUTOVERS,
  isRetainedEkidMigrationSourceCutover,
  parseEkidMigrationSourceCutover,
  type EkidMigrationSourceCutover
} from '../../../../shared/ekid-migration/ekid-migration-source-cutover'
import {
  createMigrationJournalDirectory,
  orderMigrationJournalChain
} from './migration-journal-directory'

class EkidMigrationCutoverJournalUnreadableError extends Error {
  constructor(detail: string) {
    super(`The migration journal cannot be read, so the SSH host stays fenced: ${detail}`)
    this.name = 'EkidMigrationCutoverJournalUnreadableError'
  }
}

type JournalChangeListener = (userDataPath: string) => void
let journalChangeListener: JournalChangeListener | null = null
const journalChangeSubscribers = new Set<JournalChangeListener>()
let journalRevision = 0
let cachedMigrationSummary: {
  userDataPath: string
  revision: number
  pendingInitialTargetIds: ReadonlySet<string>
  pendingAutomationTargetIds: ReadonlySet<string>
} | null = null

export function setEkidMigrationJournalChangeListener(
  listener: JournalChangeListener | null
): void {
  journalChangeListener = listener
}

export function onEkidMigrationJournalChanged(listener: JournalChangeListener): () => void {
  journalChangeSubscribers.add(listener)
  return () => {
    journalChangeSubscribers.delete(listener)
  }
}

export function getEkidMigrationJournalRevision(): number {
  return journalRevision
}

const journals = createMigrationJournalDirectory({
  directoryName: 'ekid-migration-cutovers',
  // A manifest carries catalog rows and dormant session state, never scrollback bytes.
  maxFileBytes: 16 * 1024 * 1024,
  parse: parseEkidMigrationSourceCutover,
  unreadable: (detail) => new EkidMigrationCutoverJournalUnreadableError(detail),
  onChange: (userDataPath) => {
    journalRevision += 1
    cachedMigrationSummary = null
    journalChangeListener?.(userDataPath)
    for (const subscriber of journalChangeSubscribers) {
      subscriber(userDataPath)
    }
  }
})

export function ekidMigrationCutoverJournalDirectory(userDataPath: string): string {
  return journals.directory(userDataPath)
}

/** Never skip an unreadable or untrusted journal. */
export function listEkidMigrationSourceCutovers(
  userDataPath: string
): EkidMigrationSourceCutover[] {
  return journals.list(userDataPath)
}

export function findEkidMigrationSourceCutoverForTarget(
  userDataPath: string,
  sshTargetId: string
): EkidMigrationSourceCutover | null {
  const chain = listEkidMigrationCutoverChainForTarget(userDataPath, sshTargetId)
  return chain.at(-1) ?? null
}

function getCachedEkidMigrationSummary(userDataPath: string): {
  pendingInitialTargetIds: ReadonlySet<string>
  pendingAutomationTargetIds: ReadonlySet<string>
} {
  if (
    cachedMigrationSummary &&
    cachedMigrationSummary.userDataPath === userDataPath &&
    cachedMigrationSummary.revision === journalRevision
  ) {
    return cachedMigrationSummary
  }
  const pendingInitialTargetIds = new Set<string>()
  const pendingAutomationTargetIds = new Set<string>()
  try {
    const cutoversByTargetId = new Map<string, EkidMigrationSourceCutover[]>()
    for (const cutover of listEkidMigrationSourceCutovers(userDataPath)) {
      const list = cutoversByTargetId.get(cutover.sshTargetId)
      if (list) {
        list.push(cutover)
      } else {
        cutoversByTargetId.set(cutover.sshTargetId, [cutover])
      }
    }
    for (const [targetId, entries] of cutoversByTargetId) {
      let chain: EkidMigrationSourceCutover[]
      try {
        chain = orderMigrationJournalChain(
          entries,
          (detail) => new EkidMigrationCutoverJournalUnreadableError(detail),
          `SSH target ${targetId}`
        )
      } catch {
        continue
      }
      const head = chain.at(-1)
      if (
        head &&
        !head.supersedesMigrationId &&
        (head.phase === 'source-fenced' || head.phase === 'destination-staged')
      ) {
        pendingInitialTargetIds.add(targetId)
      }
      if (
        chain.some(
          (entry) =>
            entry.phase === 'destination-committed' &&
            (entry.automationsToEnableOnServer?.length ?? 0) > 0
        )
      ) {
        pendingAutomationTargetIds.add(targetId)
      }
    }
  } catch {
    // Unreadable journal directory stays empty here; visibility checks still fail closed.
  }
  cachedMigrationSummary = {
    userDataPath,
    revision: journalRevision,
    pendingInitialTargetIds,
    pendingAutomationTargetIds
  }
  return cachedMigrationSummary
}

/** True when an initial (non-delta) migration stopped before destination-committed and can still resume. */
export function hasPendingInitialEkidMigrationForTarget(
  userDataPath: string,
  sshTargetId: string
): boolean {
  return getCachedEkidMigrationSummary(userDataPath).pendingInitialTargetIds.has(sshTargetId)
}

/** True when any committed cutover in the target's chain still owes server automation re-enables. */
export function hasPendingMovedEkidAutomationsForTarget(
  userDataPath: string,
  sshTargetId: string
): boolean {
  return getCachedEkidMigrationSummary(userDataPath).pendingAutomationTargetIds.has(sshTargetId)
}

/** Oldest first; throws unless the target's journals form one chain of delta moves. */
export function listEkidMigrationCutoverChainForTarget(
  userDataPath: string,
  sshTargetId: string
): EkidMigrationSourceCutover[] {
  const matches = listEkidMigrationSourceCutovers(userDataPath).filter(
    (cutover) => cutover.sshTargetId === sshTargetId
  )
  return orderMigrationJournalChain(
    matches,
    (detail) => new EkidMigrationCutoverJournalUnreadableError(detail),
    `SSH target ${sshTargetId}`
  )
}

/** Flush before returning so later fence writes always have a durable journal. */
export function writeEkidMigrationSourceCutover(
  userDataPath: string,
  cutover: EkidMigrationSourceCutover
): void {
  const parsed = parseEkidMigrationSourceCutover(cutover)
  const existing = listEkidMigrationSourceCutovers(userDataPath)
  // Finished retained cutovers can wait two releases; only in-flight journals count toward the bound.
  const inFlight = existing.filter(
    (entry) => entry.phase !== 'source-retired' && !isRetainedEkidMigrationSourceCutover(entry)
  )
  if (
    !existing.some((entry) => entry.migrationId === parsed.migrationId) &&
    inFlight.length >= MAX_EKID_MIGRATION_SOURCE_CUTOVERS
  ) {
    throw new Error('ekid_migration_cutover_capacity_exceeded')
  }
  journals.write(userDataPath, parsed)
}

export function removeEkidMigrationSourceCutover(userDataPath: string, migrationId: string): void {
  journals.remove(userDataPath, migrationId)
}

export function removeEkidMigrationJournalsForDestination(
  userDataPath: string,
  sshTargetId: string,
  environmentId: string
): void {
  for (const cutover of listEkidMigrationSourceCutovers(userDataPath)) {
    if (cutover.sshTargetId === sshTargetId && cutover.destinationEnvironmentId === environmentId) {
      removeEkidMigrationSourceCutover(userDataPath, cutover.migrationId)
    }
  }
}
