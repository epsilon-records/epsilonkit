import type { OrchestrationDb } from '../../../../orchestration/db/orchestration-db'
import { reportedWorkerOutcome } from '../worker/start/worker-start-receipt'

export function custodyOf(
  db: OrchestrationDb,
  dispatchId: string
): 'ready' | 'reported' | 'starting' | 'failed' {
  const worker = db.getWorkerDispatch(dispatchId)
  if (reportedWorkerOutcome(worker)) {
    return 'reported'
  }
  return worker?.state === 'ready' || worker?.state === 'starting' ? worker.state : 'failed'
}
