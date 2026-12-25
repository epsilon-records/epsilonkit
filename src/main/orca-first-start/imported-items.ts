import Database from '../sqlite/sync-database'

/** Change the copied items in place: nothing Orca still has to send is sent by EpsilonKit too. */
export function prepareImportedItems(
  databasePath: string,
  attachments: { from: string; to: string }
): number {
  const db = new Database(databasePath, { fileMustExist: true })
  try {
    db.exec('BEGIN IMMEDIATE')
    db.exec("UPDATE item_events SET mail='sent' WHERE mail='owed'")
    db.exec('DELETE FROM item_slack_intents')
    db.exec('DELETE FROM bot_pr_watches')
    const from = JSON.stringify(attachments.from).slice(1, -1)
    const to = JSON.stringify(attachments.to).slice(1, -1)
    db.prepare('UPDATE item_events SET data=replace(data, ?, ?) WHERE instr(data, ?) > 0').run(
      from,
      to,
      from
    )
    db.exec('COMMIT')
    db.pragma('wal_checkpoint(TRUNCATE)')
    const { total } = db.prepare('SELECT count(*) AS total FROM items').get() as { total: number }
    return total
  } finally {
    db.close()
  }
}
