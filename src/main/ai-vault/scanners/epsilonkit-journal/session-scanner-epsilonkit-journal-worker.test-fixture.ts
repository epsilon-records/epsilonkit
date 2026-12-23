import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import type * as EpsilonKitJournalWorker from './session-scanner-epsilonkit-journal-worker'

let client: EpsilonKitJournalWorker.EpsilonKitJournalSqliteWorkerClient | null = null

/** Mock factory body: route the journal worker API to a real reader thread running the source entry. */
export function realEpsilonKitJournalWorker(
  actual: typeof EpsilonKitJournalWorker
): typeof EpsilonKitJournalWorker {
  const require = createRequire(import.meta.url)
  const loader = require.resolve('tsx/cjs')
  const entry = resolve('src/main/foreign-sqlite-readers/foreign-sqlite-reader-entry.ts')
  const current = () => {
    client ??= new actual.EpsilonKitJournalSqliteWorkerClient({
      workerFactory: () =>
        spawnWorkerThread(`require(${JSON.stringify(loader)}); require(${JSON.stringify(entry)})`, {
          name: 'epsilonkit-foreign-sqlite-reader',
          eval: true,
          execArgv: ['--conditions=orca-source']
        })
    })
    return client
  }
  return {
    ...actual,
    getEpsilonKitJournalSqliteClient: async () => current(),
    discoverEpsilonKitJournalRowsViaWorker: (args) => current().discover(args),
    parseEpsilonKitJournalSessionViaWorker: (args) => current().parse(args),
    captureEpsilonKitJournalSessionViaWorker: (args) => current().capture(args)
  }
}

export function disposeRealEpsilonKitJournalWorker(): void {
  client?.dispose()
  client = null
}
