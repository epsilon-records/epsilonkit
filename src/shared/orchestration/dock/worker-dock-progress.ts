// What every client derives from a dock row between snapshots: elapsed, latest step and time left.
import type { WorkerDockEntry, WorkerDockStep } from './worker-dock'

/** Below this many finished runs, or this many that outlasted the elapsed time, no range is given. */
export const WORKER_ESTIMATE_MIN_RUNS = 8
export const WORKER_ESTIMATE_MIN_LONGER_RUNS = 5
/** A running worker still on one step this long is called out as quiet. */
export const WORKER_QUIET_MS = 10 * 60_000
const STEP_INPUT_MAX = 120

type ProgressRow = Pick<
  WorkerDockEntry,
  'state' | 'startedAt' | 'changedAt' | 'step' | 'comparableRunsMs'
>

export type WorkerRemaining =
  | { kind: 'range'; lowMs: number; highMs: number; runs: number }
  | { kind: 'estimating' }
  /** It has already outlasted nearly every comparable run, so they say nothing about the rest. */
  | { kind: 'longer-than-usual'; runs: number }

const ENDED: ReadonlySet<WorkerDockEntry['state']> = new Set(['failed', 'unexpected', 'saving'])

/** Ticks while the worker is open; an ended one keeps the time it ended with. */
export function workerElapsedMs(row: ProgressRow, now: number): number | null {
  if (row.startedAt === null) {
    return null
  }
  const end = ENDED.has(row.state) ? row.changedAt : now
  return end === null ? null : Math.max(0, end - row.startedAt)
}

function quantile(sorted: readonly number[], q: number): number {
  const at = q * (sorted.length - 1)
  const below = Math.floor(at)
  const above = Math.min(below + 1, sorted.length - 1)
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below)
}

/** The 10th to 90th percentile of what was left, among comparable runs that lasted longer than this
 *  one has. Null unless it is starting or running: nothing predicts how long a wait on someone takes. */
export function workerRemaining(row: ProgressRow, now: number): WorkerRemaining | null {
  if (row.state !== 'running' && row.state !== 'starting') {
    return null
  }
  const elapsed = workerElapsedMs(row, now)
  const runs = (row.comparableRunsMs ?? []).filter((ms) => Number.isFinite(ms) && ms > 0)
  if (elapsed === null || runs.length < WORKER_ESTIMATE_MIN_RUNS) {
    return { kind: 'estimating' }
  }
  const left = runs
    .filter((ms) => ms > elapsed)
    .map((ms) => ms - elapsed)
    .sort((a, b) => a - b)
  if (left.length < WORKER_ESTIMATE_MIN_LONGER_RUNS) {
    return { kind: 'longer-than-usual', runs: runs.length }
  }
  return {
    kind: 'range',
    lowMs: quantile(left, 0.1),
    highMs: quantile(left, 0.9),
    runs: runs.length
  }
}

/** How long a running worker has been on one step, once that is long enough to mention. */
export function workerQuietMs(row: ProgressRow, now: number): number | null {
  const quiet = row.state === 'running' && row.step ? now - row.step.at : 0
  return quiet >= WORKER_QUIET_MS ? quiet : null
}

const SECRET_NAME = String.raw`[\w.-]*(?:token|secret|passw(?:or)?d|passwd|api[_-]?key|access[_-]?key|private[_-]?key|credential|cookie|authorization)[\w.-]*`
const VALUE = String.raw`(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\s"'&;|]+)`
const SECRETS: readonly [RegExp, string][] = [
  [/\b(bearer|basic)\s+[^\s"']+/gi, '$1 ***'],
  [
    new RegExp(String.raw`(${SECRET_NAME}["']?\s*[=:]\s*)(?!(?:bearer|basic) \*)${VALUE}`, 'gi'),
    '$1***'
  ],
  [new RegExp(String.raw`(--?${SECRET_NAME}\s+)(?!-)${VALUE}`, 'gi'), '$1***'],
  [/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@"']+@/gi, '$1***@'],
  [
    /\b(?:sk|pk|rk|gh[a-z]|github_pat|glpat|xox[a-z]|dcap|npm|lin_api|AKIA|AIza)[-_]?[A-Za-z0-9_-]{16,}/g,
    '***'
  ],
  [/\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, '***']
]

/** One tool action as a row may show it: first line only, bounded, credentials masked. */
export function workerDockStep(
  tool: string | undefined,
  input: string | undefined,
  at: number
): WorkerDockStep | undefined {
  const name = tool?.trim()
  if (!name) {
    return undefined
  }
  let text = input?.trim().split(/[\r\n]/, 1)[0] ?? ''
  // Mask before cutting, so a cut can't leave half a credential that no longer matches.
  for (const [pattern, mask] of SECRETS) {
    text = text.replace(pattern, mask)
  }
  const chars = Array.from(text)
  const shown =
    chars.length > STEP_INPUT_MAX ? `${chars.slice(0, STEP_INPUT_MAX - 1).join('')}…` : text
  return { tool: name, ...(shown ? { input: shown } : {}), at }
}

/** The worker's own note when it is newer than its latest action, else that action; '' when neither. */
export function workerProgressSummary(
  row: Pick<WorkerDockEntry, 'progressNote' | 'progressUpdatedAt' | 'step'>
): string {
  const { step, progressNote } = row
  if (progressNote && (!step || (row.progressUpdatedAt ?? 0) >= step.at)) {
    return progressNote
  }
  return step ? [step.tool, step.input].filter(Boolean).join(': ') : (progressNote ?? '')
}
