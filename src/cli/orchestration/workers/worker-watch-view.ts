import type { WorkerDockEntry } from '../../../shared/orchestration/dock/worker-dock'
import {
  workerElapsedMs,
  workerProgressSummary,
  workerQuietMs,
  workerRemaining,
  type WorkerRemaining
} from '../../../shared/orchestration/dock/worker-dock-progress'
import { formatNativeChatDuration } from '../../../shared/native-chat/transcript/turns/native-chat-duration'

export type WatchedDock = {
  rows: readonly WorkerDockEntry[]
  helpers: ReadonlyMap<string, WatchedDock>
}

export type WatchedWorker = {
  dispatchId: string
  name: string
  title: string
  agent: string | null
  model: string | null
  state: WorkerDockEntry['state']
  startedAt: number | null
  elapsedMs: number | null
  /** The worker's own note or latest tool action; '' while it has reported neither. */
  summary: string
  /** Null when a time left makes no sense: it waits on someone, or it ended. */
  remaining: WorkerRemaining | null
  /** `remaining` and `quietMs` in words, so every client says the same thing; '' when neither applies. */
  timing: string
  quietMs: number | null
  reason: string | null
  helpers: WatchedWorker[]
}

export type WorkerWatchResult = { session: string; at: number; workers: WatchedWorker[] }

export function watchedWorkers(dock: WatchedDock, now: number): WatchedWorker[] {
  return dock.rows.map((row) => {
    const helpers = dock.helpers.get(row.id)
    const remaining = workerRemaining(row, now)
    const quietMs = workerQuietMs(row, now)
    return {
      dispatchId: row.dispatchId,
      name: row.name,
      title: row.title,
      agent: row.agent ?? null,
      model: row.model,
      state: row.state,
      startedAt: row.startedAt,
      elapsedMs: workerElapsedMs(row, now),
      summary: workerProgressSummary(row),
      remaining,
      timing: timingWords(remaining, quietMs),
      quietMs,
      reason: row.reason,
      helpers: helpers ? watchedWorkers(helpers, now) : []
    }
  })
}

const STATE_WORDS: Record<WorkerDockEntry['state'], string> = {
  starting: 'Starting',
  running: 'Running',
  waiting: 'Waiting on coordinator',
  coordinator: 'Waiting on coordinator',
  saving: 'Saving result',
  failed: 'Failed',
  unexpected: 'Stopped unexpectedly',
  stopping: 'Stopping',
  unavailable: 'Status unavailable',
  'needs-you': 'Waiting on you',
  idle: 'Idle'
}

function shortDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) {
    return `${seconds}s`
  }
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

function remainingWords(remaining: WorkerRemaining | null): string {
  switch (remaining?.kind) {
    case 'range': {
      const [low, high] = [shortDuration(remaining.lowMs), shortDuration(remaining.highMs)]
      return `usually ${low === high ? `about ${low}` : `${low} to ${high}`} left`
    }
    case 'estimating':
      return 'no time estimate yet'
    case 'longer-than-usual':
      return 'longer than most runs'
    case undefined:
      return ''
  }
}

function timingWords(remaining: WorkerRemaining | null, quietMs: number | null): string {
  const quiet = quietMs === null ? '' : `no new step for ${shortDuration(quietMs)}`
  return [remainingWords(remaining), quiet].filter(Boolean).join(' · ')
}

/** Titles, notes and commands are agents' text: a control character in one could drive the terminal. */
function plainLine(text: string, width: number): string {
  const line = text
    .trim()
    .split(/[\r\n]/, 1)[0]
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
  const chars = Array.from(line)
  return chars.length > width ? `${chars.slice(0, Math.max(0, width - 1)).join('')}…` : line
}

function workerLines(worker: WatchedWorker, columns: number, depth: number): string[] {
  const indent = '  '.repeat(depth)
  const width = Math.max(20, columns - indent.length - 1)
  const elapsed = worker.elapsedMs === null ? '' : formatNativeChatDuration(worker.elapsedMs / 1000)
  const facts = [STATE_WORDS[worker.state], elapsed, worker.timing]
  const ended = worker.state === 'failed' || worker.state === 'unexpected'
  const detail = (ended && worker.reason) || worker.summary
  return [
    `${indent}${plainLine(worker.title || worker.name, width)}`,
    `${indent}  ${plainLine(facts.filter(Boolean).join(' · '), width - 2)}`,
    ...(detail ? [`${indent}  ${plainLine(detail, width - 2)}`] : []),
    ...worker.helpers.flatMap((helper) => workerLines(helper, columns, depth + 1))
  ]
}

export function workerWatchFrame(result: WorkerWatchResult, columns: number): string {
  return result.workers.length === 0
    ? 'No workers running.'
    : result.workers.flatMap((worker) => workerLines(worker, columns, 0)).join('\n')
}
