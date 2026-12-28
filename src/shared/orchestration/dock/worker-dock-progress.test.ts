import { describe, expect, it } from 'vitest'
import {
  workerDockStep,
  workerElapsedMs,
  workerProgressSummary,
  workerQuietMs,
  workerRemaining
} from './worker-dock-progress'

const MIN = 60_000
const row = { state: 'running' as const, startedAt: 0, changedAt: 0 }
const tenRuns = [10, 1, 9, 2, 8, 3, 7, 4, 6, 5].map((minutes) => minutes * MIN)

describe('elapsed', () => {
  it('ticks while open, keeps its final time once failed, and is unknown without a start', () => {
    expect(workerElapsedMs(row, 90_000)).toBe(90_000)
    expect(workerElapsedMs({ ...row, state: 'failed', changedAt: 30_000 }, 90_000)).toBe(30_000)
    expect(workerElapsedMs({ ...row, startedAt: null }, 90_000)).toBeNull()
    expect(workerElapsedMs({ ...row, startedAt: 5_000 }, 1_000)).toBe(0)
  })
})

describe('time left', () => {
  it('gives no numbers without enough comparable runs', () => {
    expect(workerRemaining(row, MIN)).toEqual({ kind: 'estimating' })
    expect(workerRemaining({ ...row, comparableRunsMs: [] }, MIN)).toEqual({ kind: 'estimating' })
    expect(workerRemaining({ ...row, comparableRunsMs: tenRuns.slice(0, 7) }, 0)).toEqual({
      kind: 'estimating'
    })
  })

  it('ranges over only the runs that lasted longer than this one has', () => {
    // Longer than 5 min: 6..10, so 1..5 min were left.
    expect(workerRemaining({ ...row, comparableRunsMs: tenRuns }, 5 * MIN)).toEqual({
      kind: 'range',
      lowMs: 84_000,
      highMs: 276_000,
      runs: 10
    })
  })

  it('never counts down to zero: past most runs it says so', () => {
    for (const minutes of [6, 10, 500]) {
      expect(workerRemaining({ ...row, comparableRunsMs: tenRuns }, minutes * MIN)).toEqual({
        kind: 'longer-than-usual',
        runs: 10
      })
    }
  })

  it('says nothing for a worker that waits, ended or cannot be seen', () => {
    for (const state of ['needs-you', 'coordinator', 'idle', 'failed', 'unavailable'] as const) {
      expect(workerRemaining({ ...row, state, comparableRunsMs: tenRuns }, MIN)).toBeNull()
    }
  })
})

describe('summary', () => {
  const step = { tool: 'Bash', input: 'pnpm test', at: 100 }
  it('is empty when nothing was reported, else the newer of note and tool action', () => {
    expect(workerProgressSummary({})).toBe('')
    expect(workerProgressSummary({ step })).toBe('Bash: pnpm test')
    expect(workerProgressSummary({ step, progressNote: 'Tests', progressUpdatedAt: 200 })).toBe(
      'Tests'
    )
    expect(workerProgressSummary({ step, progressNote: 'Tests', progressUpdatedAt: 50 })).toBe(
      'Bash: pnpm test'
    )
  })

  it('calls a running worker quiet only after ten minutes on one step', () => {
    expect(workerQuietMs({ ...row, step }, 9 * MIN)).toBeNull()
    expect(workerQuietMs({ ...row, step }, 100 + 12 * MIN)).toBe(12 * MIN)
    expect(workerQuietMs(row, 12 * MIN)).toBeNull()
    expect(workerQuietMs({ ...row, state: 'needs-you', step }, 12 * MIN)).toBeNull()
  })
})

describe('step text', () => {
  it.each([
    ['curl -H "Authorization: Bearer abc.def123" https://x.test', 'abc.def123'],
    ["curl -H 'Authorization: Basic dXNlcjpwYXNz' https://x.test", 'dXNlcjpwYXNz'],
    ['API_KEY=hunter2value pnpm start', 'hunter2value'],
    ['export DB_PASSWORD="two words"', 'two words'],
    ['login --token hunter2value --verbose', 'hunter2value'],
    ['login --password=hunter2value', 'hunter2value'],
    ['{"client_secret": "hunter2value"}', 'hunter2value'],
    ['psql postgres://bob:hunter2value@db.test/app', 'hunter2value'],
    ['echo ghp_abcdefghijklmnopqrstuvwxyz012345', 'ghp_abcdef'],
    [`echo sk-ant-${'abcdefghijkl'.repeat(2)}`, 'abcdefghijkl'],
    [`${'x'.repeat(100)} TOKEN=hunter2value`, 'hunter']
  ])('masks the credential in %s', (input, secret) => {
    const step = workerDockStep('Bash', input, 1)
    expect(step?.input).not.toContain(secret)
  })

  it('keeps ordinary input, one line and bounded', () => {
    expect(workerDockStep('Read', 'src/auth/token-store.ts', 1)).toEqual({
      tool: 'Read',
      input: 'src/auth/token-store.ts',
      at: 1
    })
    expect(workerDockStep('Bash', 'pnpm test\nrm x', 1)?.input).toBe('pnpm test')
    expect(workerDockStep('Bash', 'y'.repeat(500), 1)?.input).toHaveLength(120)
    expect(workerDockStep(' ', 'x', 1)).toBeUndefined()
  })
})
