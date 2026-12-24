import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { countLeaveDays, hireEmployee, showEmployee } from './employees.mjs'
import {
  classifyFailure,
  dateFrom,
  detectFailedStates,
  isUsageLimit,
  parseOrcaFailureRows,
  parsePiSessionText,
  readOrcaFailedStates,
  recordDetectedFailures,
  recordFailedStateLeave,
  resolveEmployeeId,
  sweepFailedStates
} from './failed-state.mjs'

const require = createRequire(import.meta.url)
const seed = () => ({ schema_version: 1, employees: [] })
const withEmployee = () => {
  const data = seed()
  const hired = hireEmployee(data, {
    firstName: 'Ada',
    lastName: 'Lovelace',
    bot: '11111111-2222-3333-4444-555555555555',
    legacyBot: 'ada',
    orcaName: 'Ada Lovelace'
  })
  return { data, id: hired.id }
}

test('usage-limit stops are detected from pi and Orca text', () => {
  assert.equal(
    classifyFailure({
      stopReason: 'error',
      errorMessage: '403: Workspace monthly budget of $70.00 exceeded. Contact your org admin.'
    }),
    'usage-limit'
  )
  assert.equal(
    classifyFailure({
      reason:
        "Agent terminated early due to an API error: You've hit your 5-hour limit (error type rate_limit, HTTP 429)"
    }),
    'usage-limit'
  )
  assert.equal(
    classifyFailure({
      errorMessage: '402: This request requires more credits, or fewer max_tokens.'
    }),
    'usage-limit'
  )
  assert.equal(isUsageLimit('ordinary text'), false)
})

test('provider-error turn failures are detected', () => {
  assert.equal(
    classifyFailure({ stopReason: 'error', errorMessage: '520: upstream provider unavailable' }),
    'provider-error'
  )
  assert.equal(classifyFailure({ stopReason: 'error' }), 'provider-error')
  assert.equal(
    classifyFailure({
      failureKind: 'providerResponseFailed',
      provenance: 'turn_failure',
      body: "Codex couldn't finish this response."
    }),
    'provider-error'
  )
})

test('mid-task worker failures are detected', () => {
  assert.equal(
    classifyFailure({
      state: 'failed',
      reason: 'Worker structworker_x hit an error while running task "Sync contract"'
    }),
    'worker-failure'
  )
  assert.equal(
    classifyFailure({
      status: 'failed',
      outcome: 'failed',
      provenance: 'worker_report',
      body: 'The worker stopped without a report.'
    }),
    'worker-failure'
  )
})

test('a clean stop is not a failed state and records nothing', () => {
  assert.equal(classifyFailure({ stopReason: 'stop' }), null)
  assert.equal(classifyFailure({ stopReason: 'toolUse' }), null)
  assert.equal(classifyFailure({ status: 'completed', outcome: 'succeeded' }), null)
  assert.equal(classifyFailure({}), null)
  const { data, id } = withEmployee()
  const result = recordDetectedFailures(data, [
    { source: 'pi-session', agentRef: 'ada', date: '2026-12-24', stopReason: 'stop' }
  ])
  assert.equal(result.recorded.length, 0)
  assert.equal(result.unresolved.length, 0)
  assert.equal(result.skipped.length, 1)
  assert.equal(countLeaveDays(showEmployee(data, id), 'sick'), 0)
})

test('recording a failed state is idempotent per agent per day', () => {
  const { data, id } = withEmployee()
  const first = recordFailedStateLeave(data, id, {
    date: '2026-12-24',
    case: 'usage-limit',
    evidence: 'budget exceeded'
  })
  const second = recordFailedStateLeave(data, id, {
    date: '2026-12-24',
    case: 'provider-error',
    evidence: 'a later failure the same day'
  })
  assert.equal(first.added, true)
  assert.equal(second.added, false)
  assert.equal(second.reason, 'already-recorded')
  const employee = showEmployee(data, id)
  assert.equal(
    employee.leave.filter((entry) => entry.type === 'sick' && entry.date === '2026-12-24').length,
    1
  )
  assert.equal(countLeaveDays(employee, 'sick'), 1)
  // A different day still records.
  assert.equal(
    recordFailedStateLeave(data, id, { date: '2026-12-25', case: 'worker-failure' }).added,
    true
  )
  assert.equal(countLeaveDays(showEmployee(data, id), 'sick'), 2)
})

test('recordDetectedFailures records one sick day for each case and dedupes the same day', () => {
  const { data, id } = withEmployee()
  const signals = [
    {
      source: 'pi-session',
      agentRef: 'ada',
      date: '2026-12-24',
      case: 'usage-limit',
      evidence: 'budget'
    },
    {
      source: 'orca-dispatch',
      agentRef: 'ada',
      date: '2026-12-24',
      case: 'provider-error',
      evidence: '520'
    },
    {
      source: 'orca-worker',
      agentRef: 'ada',
      date: '2026-12-25',
      case: 'worker-failure',
      evidence: 'worker error'
    }
  ]
  const result = recordDetectedFailures(data, signals)
  assert.equal(result.recorded.length, 2)
  assert.equal(result.skipped.length, 1)
  assert.equal(countLeaveDays(showEmployee(data, id), 'sick'), 2)
})

test('unresolved signals are reported, not attributed to the wrong agent', () => {
  const { data } = withEmployee()
  const result = recordDetectedFailures(data, [
    {
      source: 'orca-dispatch',
      agentRef: 'unknown-session',
      date: '2026-12-24',
      case: 'worker-failure'
    }
  ])
  assert.equal(result.recorded.length, 0)
  assert.equal(result.unresolved.length, 1)
})

test('resolveEmployeeId matches id, bot UUID, orcaName, legacy handle and stored Orca session ids', () => {
  const { data, id } = withEmployee()
  data.employees[0].orcaSessionIds = ['aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']
  assert.equal(resolveEmployeeId(data, id), id)
  assert.equal(resolveEmployeeId(data, '11111111-2222-3333-4444-555555555555'), id)
  assert.equal(resolveEmployeeId(data, 'ada'), id)
  assert.equal(resolveEmployeeId(data, 'Ada Lovelace'), id)
  assert.equal(resolveEmployeeId(data, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'), id)
  assert.equal(resolveEmployeeId(data, ['unknown', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']), id)
  assert.equal(resolveEmployeeId(data, 'nobody'), null)
})

test('a worker-failure signal resolves through the stored Orca session id', () => {
  const { data, id } = withEmployee()
  data.employees[0].orcaSessionIds = ['aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']
  // This is the Orca shape that used to come back unresolved: the failing worker's
  // dispatch is identified by its creator session (the employee's Orca session).
  const signals = parseOrcaFailureRows({
    dispatchRows: [
      {
        id: 'ctx_worker_failure',
        creator_orca_session_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        assignee_orca_session_id: 'ffffffff-0000-0000-0000-000000000000',
        assignee_handle: 'structworker_ffffffff-0000-0000-0000-000000000000',
        status: 'failed',
        completed_at: '2026-12-24T10:00:00.000Z',
        last_failure: JSON.stringify({
          provenance: 'worker_report',
          outcome: 'failed',
          body: 'The worker stopped without a report.'
        })
      }
    ]
  })
  const result = recordDetectedFailures(data, signals)
  assert.equal(result.unresolved.length, 0)
  assert.equal(result.recorded.length, 1)
  assert.equal(result.recorded[0].employeeId, id)
  assert.equal(countLeaveDays(showEmployee(data, id), 'sick'), 1)
})

test('provider failures link to the employee through the dispatch creator session', () => {
  const { data, id } = withEmployee()
  data.employees[0].orcaSessionIds = ['creator-session-uuid']
  const signals = parseOrcaFailureRows({
    providerRows: [
      {
        source: 'worker-session',
        changed_at: 1798000000000,
        entry: JSON.stringify({
          state: 'failed',
          reason: 'rate_limit HTTP 429',
          source: 'worker-session'
        })
      }
    ],
    sessionCreators: { 'worker-session': 'creator-session-uuid' }
  })
  const result = recordDetectedFailures(data, signals)
  assert.equal(result.recorded.length, 1)
  assert.equal(result.recorded[0].employeeId, id)
  assert.equal(result.recorded[0].case, 'usage-limit')
})

test('pi session JSONL parses error turns and ignores clean turns', () => {
  const lines = [
    { type: 'message', timestamp: '2026-12-24T10:00:00.000Z', message: { stopReason: 'toolUse' } },
    {
      type: 'message',
      timestamp: '2026-12-24T10:05:00.000Z',
      message: {
        stopReason: 'error',
        errorMessage: '403: Workspace monthly budget of $70.00 exceeded'
      }
    },
    { type: 'message', timestamp: '2026-12-25T10:05:00.000Z', message: { stopReason: 'stop' } },
    {
      type: 'message',
      timestamp: '2026-12-25T11:00:00.000Z',
      message: { stopReason: 'error', errorMessage: '520: provider error' }
    }
  ]
    .map((entry) => JSON.stringify(entry))
    .join('\n')
  const file = '/home/agent/.pi/agent/sessions/--home-agent-.orca-bots-ada--/session.jsonl'
  const signals = parsePiSessionText(lines, { file })
  assert.equal(signals.length, 2)
  assert.equal(signals[0].case, 'usage-limit')
  assert.equal(signals[0].agentRef, 'ada')
  assert.equal(signals[0].date, '2026-12-24')
  assert.equal(signals[1].case, 'provider-error')
  assert.equal(signals[1].date, '2026-12-25')
  assert.equal(dateFrom('2026-12-25T23:59:00.000Z'), '2026-12-25')
})

test('Orca rows map to the three cases', () => {
  const signals = parseOrcaFailureRows({
    dispatchRows: [
      {
        id: 'ctx_budget',
        assignee_orca_session_id: 'session-1',
        status: 'failed',
        completed_at: '2026-12-24T10:00:00.000Z',
        last_failure: JSON.stringify({
          provenance: 'turn_failure',
          failureKind: 'providerResponseFailed',
          outcome: 'failed',
          body: "Pi couldn't finish this response: 403: Workspace monthly budget of $70.00 exceeded"
        })
      },
      {
        id: 'ctx_provider',
        assignee_orca_session_id: 'session-2',
        status: 'failed',
        completed_at: '2026-12-25T10:00:00.000Z',
        last_failure: JSON.stringify({
          provenance: 'turn_failure',
          failureKind: 'providerResponseFailed',
          outcome: 'failed',
          body: "Codex couldn't finish this response. Open Details."
        })
      },
      {
        id: 'ctx_worker',
        assignee_orca_session_id: 'session-3',
        status: 'failed',
        completed_at: '2026-12-26T10:00:00.000Z',
        last_failure: JSON.stringify({
          provenance: 'worker_report',
          outcome: 'failed',
          body: 'The worker stopped without a report.'
        })
      }
    ],
    workerRows: [
      {
        dispatch_id: 'ctx_worker',
        source: 'session-3',
        state: 'failed',
        changed_at: 1798000000000,
        reason: 'Worker hit an error while running task',
        model: 'deepseek'
      }
    ],
    providerRows: [
      {
        source: 'session-4',
        changed_at: 1798000000000,
        entry: JSON.stringify({
          state: 'failed',
          reason: "You've hit your 5-hour limit (rate_limit, HTTP 429)",
          source: 'session-4'
        })
      }
    ]
  })
  const cases = signals.map((signal) => signal.case)
  assert.ok(cases.includes('usage-limit'))
  assert.ok(cases.includes('provider-error'))
  assert.ok(cases.includes('worker-failure'))
  assert.equal(signals.length, 5)
})

test('readOrcaFailedStates reads a real sqlite database', () => {
  const { DatabaseSync } = require('node:sqlite')
  const dir = mkdtempSync(join(tmpdir(), 'ek-orca-'))
  try {
    const dbPath = join(dir, 'orchestration.db')
    const db = new DatabaseSync(dbPath)
    db.exec(`
      CREATE TABLE dispatch_contexts (id TEXT, assignee_orca_session_id TEXT, assignee_handle TEXT, creator_orca_session_id TEXT, status TEXT, last_failure TEXT, completed_at TEXT);
      CREATE TABLE worker_dock_facts (dispatch_id TEXT, source TEXT, state TEXT, changed_at INTEGER, reason TEXT, model TEXT);
      CREATE TABLE worker_dock_provider_failures (source TEXT, changed_at INTEGER, entry TEXT);
    `)
    db.prepare('INSERT INTO worker_dock_facts VALUES (?,?,?,?,?,?)').run(
      'ctx_1',
      'session-a',
      'failed',
      1798000000000,
      'Worker hit an error',
      'deepseek'
    )
    db.prepare('INSERT INTO dispatch_contexts VALUES (?,?,?,?,?,?,?)').run(
      'ctx_2',
      'session-b',
      null,
      'session-creator',
      'failed',
      JSON.stringify({
        provenance: 'turn_failure',
        failureKind: 'providerResponseFailed',
        body: '403: budget exceeded'
      }),
      '2026-12-24T10:00:00.000Z'
    )
    db.prepare('INSERT INTO worker_dock_provider_failures VALUES (?,?,?)').run(
      'session-c',
      1798000000000,
      JSON.stringify({ state: 'failed', reason: 'rate_limit HTTP 429', source: 'session-c' })
    )
    db.close()
    const signals = readOrcaFailedStates(dbPath)
    assert.equal(signals.length, 3)
    assert.ok(signals.some((signal) => signal.case === 'worker-failure'))
    assert.ok(signals.some((signal) => signal.case === 'usage-limit'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('sweepFailedStates persists once and stays idempotent on a second sweep', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ek-sweep-'))
  try {
    const file = join(dir, 'employees.json')
    const seeded = seed()
    hireEmployee(seeded, {
      firstName: 'Ada',
      lastName: 'Lovelace',
      bot: '11111111-2222-3333-4444-555555555555',
      legacyBot: 'ada'
    })
    writeFileSync(file, JSON.stringify(seeded))
    const signals = [
      {
        source: 'pi-session',
        agentRef: 'ada',
        date: '2026-12-24',
        case: 'usage-limit',
        evidence: 'budget'
      },
      {
        source: 'orca-worker',
        agentRef: 'ada',
        date: '2026-12-24',
        case: 'worker-failure',
        evidence: 'worker error'
      }
    ]
    const first = sweepFailedStates(file, { signals })
    assert.equal(first.recorded.length, 1)
    const second = sweepFailedStates(file, { signals })
    assert.equal(second.recorded.length, 0)
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(countLeaveDays(saved.employees[0], 'sick'), 1)
    const events = readFileSync(join(dir, 'employees-events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
    assert.equal(events.length, 2)
    assert.equal(events.at(-1).type, 'employee.failed-state')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('detectFailedStates reports missing sources as gaps', () => {
  const result = detectFailedStates({
    piSessionsDir: '/nonexistent/pi',
    orcaDb: '/nonexistent/orca.db'
  })
  assert.equal(result.signals.length, 0)
  assert.equal(result.gaps.length, 2)
})
