import type { WorkerDockEntry } from '../../../../shared/orchestration/dock/worker-dock'
import type { OrchestrationDb } from '../db/orchestration-db'
import type { WorkerDockActivity } from './worker-dock-activity'
import { comparableWorkerRunsMs } from './worker-dock-comparable-runs'
import { epoch } from './worker-dock-row-values'

/** What an open worker's row says about its progress: its own note, its latest step and how long
 *  comparable runs took. */
export function workerDockProgressFields(
  db: OrchestrationDb,
  row: Readonly<Record<string, unknown>>,
  agent: string | null,
  activity: WorkerDockActivity | undefined
): Pick<WorkerDockEntry, 'progressNote' | 'progressUpdatedAt' | 'step' | 'comparableRunsMs'> {
  const by = typeof row.model === 'string' ? { model: row.model } : agent ? { agent } : null
  return {
    ...(typeof row.progress_note === 'string' && row.progress_note
      ? {
          progressNote: row.progress_note,
          progressUpdatedAt: epoch(row.progress_updated_at) ?? undefined
        }
      : {}),
    ...(activity?.step ? { step: activity.step } : {}),
    ...(by ? { comparableRunsMs: comparableWorkerRunsMs(db, by, row.follow_up === 1) } : {})
  }
}
