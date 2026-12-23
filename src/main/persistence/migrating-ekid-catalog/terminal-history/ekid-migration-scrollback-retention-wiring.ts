import type { Store } from '../../loading-store/store'
import {
  listEkidMigrationSourceCutovers,
  setEkidMigrationJournalChangeListener
} from '../cutover-journals/ekid-migration-cutover-journal'

export function installEkidMigrationScrollbackRetention(
  userDataPath: string,
  store: Pick<Store, 'syncEkidMigrationScrollbackRetention'>
): void {
  const sync = (path: string): void => {
    try {
      // Retain bytes until durable commit/abort; closed tabs must still upload on retry.
      const pending = listEkidMigrationSourceCutovers(path).filter(
        (cutover) => cutover.phase === 'source-fenced' || cutover.phase === 'destination-staged'
      )
      store.syncEkidMigrationScrollbackRetention(pending.map((cutover) => cutover.manifest))
    } catch (error) {
      // An unreadable journal keeps whatever is held; releasing on a guess could lose bytes.
      console.warn('[ekid-migration] Could not sync scrollback retention:', error)
    }
  }
  setEkidMigrationJournalChangeListener(sync)
  sync(userDataPath)
}
