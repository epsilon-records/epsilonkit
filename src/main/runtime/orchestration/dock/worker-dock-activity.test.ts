import { latestDockStep } from './worker-dock-steps'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WORKER_DOCK_UNVERIFIED_READY_MS } from '../../../../shared/orchestration/dock/worker-dock'
import { OrchestrationDb } from '../db/orchestration-db'
import { readWorkerDock } from './worker-dock-read'
import { refreshWorkerDockActivity } from './worker-dock-activity'
import type { FleetSessionObservation } from '../../../../shared/orchestration/fleet/orchestration-fleet-projection'
import type * as SessionWorkerLiveness from '../workers/lifecycle/session-worker-liveness'

// The host's verdict on each structured worker's session, as the session-record store would give it.
const sessions = new Map<string, FleetSessionObservation>()
vi.mock('../workers/lifecycle/session-worker-liveness', async (importOriginal) => {
  const actual = await importOriginal<typeof SessionWorkerLiveness>()
  return {
    ...actual,
    createSessionWorkerLivenessReader:
      () =>
      (worker: { agentTerminalHandle: string | null }): FleetSessionObservation | undefined =>
        worker.agentTerminalHandle ? sessions.get(worker.agentTerminalHandle) : undefined
  }
})

const source = '11111111-1111-4111-8111-111111111111'
const party = `orca_session_id:${source}`
let db: OrchestrationDb
beforeEach(() => {
  db = new OrchestrationDb(':memory:')
})
afterEach(() => {
  db.close()
  sessions.clear()
  vi.useRealTimers()
})

function readyStructuredWorker(handle: string, sessionId: string): string {
  const task = db.createTask({ runId: 'run_legacy_local', spec: 'Tidy the release notes' })
  const { dispatch } = db.createStartingWorkerDispatch({
    creator: { kind: 'system' },
    maxDepth: 10,
    taskId: task.id,
    startOptions: { agent: 'claude' }
  })
  db.db
    .prepare('UPDATE dispatch_contexts SET creator_orca_session_id = ? WHERE id = ?')
    .run(source, dispatch.id)
  db.db
    .prepare("UPDATE worker_dispatches SET state = 'ready' WHERE dispatch_id = ?")
    .run(dispatch.id)
  db.db
    .prepare(
      'UPDATE dispatch_contexts SET assignee_handle = ?, assignee_pane_key = ?, process_incarnation = ? WHERE id = ?'
    )
    .run(handle, `pane_${sessionId}`, `structured:${sessionId}`, dispatch.id)
  return dispatch.id
}

// After Orca quits mid-turn, a structured worker's chat has no provider child and no status row.
const runtime: Parameters<typeof refreshWorkerDockActivity>[2] = {
  readAgentStatusOfPanes: () => [],
  readObservedAgentStatusPaneIdentityFn: () => ({ kind: 'unobserved' }),
  getAgentStatusTerminalHandleForPaneKey: () => undefined,
  getTerminalProcessIncarnation: () => null
}

describe('worker dock activity verdict', () => {
  it('shows a worker whose session exited as stopped, not as unavailable, and keeps Stop', () => {
    const exited = readyStructuredWorker('structworker_exited', 'session-exited')
    const unknown = readyStructuredWorker('structworker_unknown', 'session-unknown')
    sessions.set('structworker_exited', { status: 'exited' })
    sessions.set('structworker_unknown', {
      status: 'unverifiable',
      detail: 'The session runs on another host.'
    })

    refreshWorkerDockActivity(db, party, runtime)
    const rows = readWorkerDock(db, { party, direction: 'around', currentOnly: true }).rows

    expect(rows.find((row) => row.dispatchId === exited)).toMatchObject({
      state: 'unexpected',
      // Its dispatch is still open: Stop settles it and there is nothing to clear.
      stoppable: true,
      settlement: null
    })
    // Only a session Orca cannot observe stays unavailable.
    expect(rows.find((row) => row.dispatchId === unknown)?.state).toBe('unavailable')
  })

  it('ages an exited, unsettled worker out of current work like an unverifiable one', () => {
    const now = 1794657600000
    vi.useFakeTimers({ now, toFake: ['Date'] })
    const recent = readyStructuredWorker('structworker_recent', 'session-recent')
    const old = readyStructuredWorker('structworker_old', 'session-old')
    sessions.set('structworker_recent', { status: 'exited' })
    sessions.set('structworker_old', { status: 'exited' })
    const changedAt = db.db.prepare(
      'UPDATE worker_dock_facts SET changed_at = ? WHERE dispatch_id = ?'
    )
    changedAt.run(now - 60_000, recent)
    changedAt.run(now - WORKER_DOCK_UNVERIFIED_READY_MS - 60_000, old)

    refreshWorkerDockActivity(db, party, runtime)
    const current = readWorkerDock(db, { party, direction: 'around', currentOnly: true })

    expect(current.identities.map((row) => row.dispatchId)).toEqual([recent])
  })
})

describe('worker dock progress facts', () => {
  it('dates a new action even when it is shown the same as the last one', () => {
    const path = 'x'.repeat(200)
    const first = latestDockStep(undefined, { toolName: 'Read', toolInput: `${path}a` }, 1)
    expect(latestDockStep(first, { toolName: 'Read', toolInput: `${path}a` }, 2).step?.at).toBe(1)
    expect(latestDockStep(first, { toolName: 'Read', toolInput: `${path}b` }, 2).step?.at).toBe(2)
  })

  function finished(
    model: string | undefined,
    seconds: number,
    state = 'succeeded',
    followUpOf?: string,
    agent = 'claude'
  ) {
    const id = readyStructuredWorker(`structworker_${Math.random()}`, `session-${Math.random()}`)
    const options = JSON.stringify({ launch: { effective: { agent, model } } })
    db.db
      .prepare(
        "UPDATE worker_dispatches SET state = ?, start_options = ?, created_at = '2026-12-01 10:00:00' WHERE dispatch_id = ?"
      )
      .run(state, options, id)
    db.db
      .prepare(
        "UPDATE dispatch_contexts SET completed_at = datetime('2026-12-01 10:00:00', ? || ' seconds'), follow_up_of_dispatch_id = ? WHERE id = ?"
      )
      .run(seconds, followUpOf ?? null, id)
    return id
  }

  it('compares a worker only with finished runs of its own model and kind', () => {
    const first = finished('model-a', 60)
    finished('model-a', 120)
    finished('model-b', 999)
    finished('model-a', 888, 'failed')
    finished('model-a', 777, 'succeeded', first)
    const live = finished('model-a', 0, 'ready')
    const row = readWorkerDock(db, { party, direction: 'around', currentOnly: true }).rows.find(
      (entry) => entry.dispatchId === live
    )
    expect(row?.comparableRunsMs?.toSorted((a, b) => a - b)).toEqual([60_000, 120_000])
  })

  it('compares a worker with no known model only with such runs of the same agent', () => {
    finished(undefined, 60, 'succeeded', undefined, 'opencode')
    finished(undefined, 999)
    finished('model-a', 888, 'succeeded', undefined, 'opencode')
    const live = finished(undefined, 0, 'ready', undefined, 'opencode')
    const row = readWorkerDock(db, { party, direction: 'around', currentOnly: true }).rows.find(
      (entry) => entry.dispatchId === live
    )
    expect(row?.comparableRunsMs).toEqual([60_000])
  })

  it('keeps a worker whose start was never confirmed while its agent works, and only then', () => {
    vi.useFakeTimers({ now: 1798300000000 })
    const working = finished('model-a', 0, 'start_unknown')
    const silent = finished('model-a', 0, 'start_unknown')
    const bind = db.db.prepare(
      'UPDATE dispatch_contexts SET assignee_handle = ?, process_incarnation = ? WHERE id = ?'
    )
    bind.run('structworker_busy', 'structured:busy', working)
    bind.run('structworker_silent', 'structured:silent', silent)
    db.db
      .prepare('UPDATE worker_dock_facts SET changed_at = ? WHERE source = ?')
      .run(1798300000000 - 3 * 60 * 60_000, source)
    const pane = db.db
      .prepare('SELECT assignee_pane_key AS pane FROM dispatch_contexts WHERE id = ?')
      .get(working)?.pane
    refreshWorkerDockActivity(db, party, {
      readAgentStatusOfPanes: ([paneKey]) =>
        paneKey === pane
          ? [
              {
                paneKey,
                state: 'working',
                prompt: '',
                connectionId: null,
                receivedAt: 1798300000000,
                stateStartedAt: 100
              }
            ]
          : [],
      readObservedAgentStatusPaneIdentityFn: (paneKey) =>
        paneKey === pane
          ? {
              kind: 'observed',
              dispatchId: working,
              terminalHandle: 'structworker_busy',
              processIncarnation: 'structured:busy'
            }
          : { kind: 'unobserved' },
      getAgentStatusTerminalHandleForPaneKey: () => 'structworker_busy',
      getTerminalProcessIncarnation: () => 'structured:busy'
    })
    const current = readWorkerDock(db, { party, direction: 'around', currentOnly: true })
    expect(current.rows.map((row) => [row.dispatchId, row.state])).toEqual([[working, 'running']])
  })

  it('dates a step from when it began and keeps the running time beside it', () => {
    vi.useFakeTimers({ now: 1798300000000 })
    const id = readyStructuredWorker('structworker_step', 'session-step')
    let tool = { toolName: 'Bash', toolInput: 'API_KEY=hunter2value pnpm test' }
    const live: Parameters<typeof refreshWorkerDockActivity>[2] = {
      ...runtime,
      readAgentStatusOfPanes: ([paneKey]) => [
        {
          paneKey,
          state: 'working',
          prompt: '',
          connectionId: null,
          receivedAt: Date.now(),
          stateStartedAt: 100,
          ...tool
        }
      ],
      readObservedAgentStatusPaneIdentityFn: () => ({
        kind: 'observed',
        dispatchId: id,
        terminalHandle: 'structworker_step',
        processIncarnation: 'structured:session-step'
      }),
      getAgentStatusTerminalHandleForPaneKey: () => 'structworker_step',
      getTerminalProcessIncarnation: () => 'structured:session-step'
    }
    const read = () => {
      refreshWorkerDockActivity(db, party, live)
      return readWorkerDock(db, { party, direction: 'around' }).rows[0]
    }
    const step = { tool: 'Bash', input: 'API_KEY=*** pnpm test', at: 1798300000000 }
    expect(read()).toMatchObject({ state: 'running', changedAt: 1798300000000, step })
    vi.setSystemTime(1798300060000)
    expect(read()).toMatchObject({ changedAt: 1798300000000, step })
    tool = { toolName: 'Read', toolInput: 'src/a.ts' }
    expect(read()).toMatchObject({
      changedAt: 1798300000000,
      step: { tool: 'Read', input: 'src/a.ts', at: 1798300060000 }
    })
  })
})
