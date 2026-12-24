import Database from '../sqlite/sync-database'
import { rewritePathsDeep, type PathRewrite } from './orca-path-rewrite'

type JsonObject = Record<string, unknown>

/**
 * Orca's running agents belong to Orca. A copied live lease would let EpsilonKit adopt or stop
 * them, so every imported chat starts released, like a chat whose agent has ended.
 */
export function toImportedChatRecord(
  record: JsonObject,
  options: { rewrite: PathRewrite; now: number }
): JsonObject {
  const { lastRunPlacement: _placement, ...rest } = rewritePathsDeep(
    record,
    options.rewrite
  ) as JsonObject
  const lease = rest.lease as JsonObject | undefined
  if (!lease) {
    return rest
  }
  const fence = Number(lease.runtimeFence)
  if (lease.claimStatus === 'released') {
    const { resumeByMail: _resume, ...evidence } = (lease.deathEvidence ?? {}) as JsonObject
    return {
      ...rest,
      lease: { ...lease, deathEvidence: lease.deathEvidence ? evidence : null }
    }
  }
  return {
    ...rest,
    lease: {
      ...lease,
      runtimeFence: Math.max(fence, Number(lease.minimumNextFence ?? 0)) + 1,
      ownerProcess: null,
      reservedSpawnToken: null,
      handoffStage: null,
      handoffOperationId: null,
      claimStatus: 'released',
      unreconciled: false,
      deathEvidence: {
        kind: 'exit-observed',
        detail: 'copied from Orca, where this chat may still be running',
        observedAt: options.now,
        ownerFence: fence
      }
    }
  }
}

const CHAT_ITEM_PATH_COLUMNS = ['payload_json', 'detail_json', 'outline_source_json'] as const

/** Change the copied chat history in place. Returns the number of chats. */
export function prepareImportedChats(
  databasePath: string,
  options: {
    rewrite: PathRewrite
    attachments: { from: string; to: string }
    now: number
  }
): number {
  const db = new Database(databasePath, { fileMustExist: true })
  try {
    db.exec('BEGIN IMMEDIATE')
    const records = db
      .prepare('SELECT session_id, record_json FROM agent_session_records')
      .all() as { session_id: string; record_json: string }[]
    const update = db.prepare(
      'UPDATE agent_session_records SET record_json=? WHERE session_id=?'
    )
    for (const row of records) {
      const record = toImportedChatRecord(JSON.parse(row.record_json) as JsonObject, options)
      update.run(JSON.stringify(record), row.session_id)
    }
    // A message still waiting in Orca would be sent twice; it returns to the chat to send by hand.
    db.exec("UPDATE journal_queue_cards SET state='returned' WHERE state='waiting'")
    db.exec('DELETE FROM pr_pending_actions')
    rewriteAttachmentPaths(db, options.attachments)
    db.exec('COMMIT')
    db.pragma('wal_checkpoint(TRUNCATE)')
    return records.length
  } finally {
    db.close()
  }
}

/** JSON text holds a Windows path with doubled backslashes. */
function jsonText(path: string): string {
  return JSON.stringify(path).slice(1, -1)
}

function rewriteAttachmentPaths(
  db: Database.Database,
  attachments: { from: string; to: string }
): void {
  const from = jsonText(attachments.from)
  const to = jsonText(attachments.to)
  const matches = CHAT_ITEM_PATH_COLUMNS.map((column) => `instr(${column}, ?) > 0`).join(' OR ')
  const assignments = CHAT_ITEM_PATH_COLUMNS.map((column) => `${column}=replace(${column}, ?, ?)`)
  // The prepared display copy holds the same paths, so it is dropped and made again when read.
  db.prepare(
    `UPDATE journal_items SET ${assignments.join(', ')},
       wire_version=NULL, wire_bytes=NULL, wire_json=NULL, wire_blob=NULL
     WHERE ${matches}`
  ).run(...CHAT_ITEM_PATH_COLUMNS.flatMap(() => [from, to]), ...CHAT_ITEM_PATH_COLUMNS.map(() => from))
}
