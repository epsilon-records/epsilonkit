import type { OrchestrationDb } from '../db/orchestration-db'
import { workerStartOptionsAgent } from '../workers/launch/worker-launch-observation'
import { epoch } from './worker-dock-row-values'

const COMPARABLE_RUNS = 40
/** Runs with no recorded model are read this deep, then narrowed to one agent. */
const UNKNOWN_MODEL_SCAN = 200
const CACHE_MS = 60_000

type Cached = { at: number; runs: number[] }
const caches = new WeakMap<OrchestrationDb, Map<string, Cached>>()

/** How long the newest finished runs of this model took, or of this agent when neither side
 *  recorded a model. Follow-ups are kept apart: they continue
 *  earlier work and run shorter. Read at most once a minute, since every open dock read asks. */
export function comparableWorkerRunsMs(
  db: OrchestrationDb,
  by: { model: string } | { agent: string },
  followUp: boolean,
  now = Date.now()
): number[] {
  const cache = caches.get(db) ?? new Map<string, Cached>()
  caches.set(db, cache)
  const key = JSON.stringify([by, followUp])
  const cached = cache.get(key)
  if (cached && now - cached.at < CACHE_MS) {
    return cached.runs
  }
  const model = 'model' in by ? by.model : null
  const runs = db.db
    .prepare(
      `SELECT w.created_at, w.start_options, d.completed_at FROM worker_dock_facts f
      JOIN dispatch_contexts d ON d.id = f.dispatch_id
      JOIN worker_dispatches w ON w.dispatch_id = f.dispatch_id
      WHERE f.state = 'succeeded' AND f.model IS ? AND d.completed_at IS NOT NULL
        AND (d.follow_up_of_dispatch_id IS NOT NULL) = ?
      ORDER BY f.changed_at DESC LIMIT ${model === null ? UNKNOWN_MODEL_SCAN : COMPARABLE_RUNS}`
    )
    .all(model, followUp ? 1 : 0)
    .filter(
      (row) => !('agent' in by) || workerStartOptionsAgent(String(row.start_options)) === by.agent
    )
    .slice(0, COMPARABLE_RUNS)
    .flatMap((row) => {
      const [start, end] = [epoch(row.created_at), epoch(row.completed_at)]
      return start !== null && end !== null && end > start ? [end - start] : []
    })
  cache.set(key, { at: now, runs })
  return runs
}
