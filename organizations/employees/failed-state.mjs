#!/usr/bin/env node
// Automatic failed-state detection for the HR leave policy (hr.md v4).
//
// An agent that stops in a failed state is out sick for that day and draws on
// sick leave. The three failed states are:
//   - usage-limit      a usage / credit / rate / budget limit stopped the turn;
//   - provider-error   a provider (model/API) turn failure;
//   - worker-failure   a supervised worker failed mid-task.
//
// Detection reads the real signals this environment exposes; it does not invent
// an API:
//   - pi session JSONL under ~/.pi/agent/sessions (assistant messages with
//     stopReason "error" and an errorMessage) for usage-limit / provider-error;
//   - Orca's orchestration database (~/.config/orca/orchestration.db):
//       * worker_dock_facts rows in state "failed"   -> worker-failure;
//       * dispatch_contexts.last_failure JSON        -> turn_failure /
//         providerResponseFailed / worker_report;
//       * worker_dock_provider_failures entries with a reason -> provider error
//         or usage limit.
//
// Recording reuses the leave machinery in employees.mjs: the `leave` array,
// addLeaveEntry and countLeaveDays. It is idempotent per agent per calendar
// day: a second failure on the same day never adds or counts a second sick day.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { DATE_RE, addLeaveEntry, mutate, showEmployee } from './employees.mjs'

const require = createRequire(import.meta.url)

export const FAILED_STATE_CASES = ['usage-limit', 'provider-error', 'worker-failure']

// Text patterns that identify a usage / credit / rate / budget limit rather
// than a generic provider error. Kept broad on purpose: misclassifying a limit
// as a provider error would still record the day, only under a different case.
export const USAGE_LIMIT_PATTERNS = [
  /rate[_ -]?limit/i,
  /\b429\b/,
  /\b402\b/,
  /usage (?:credits?|limit)/i,
  /\b5-hour limit\b/i,
  /budget[^.\n]*exceeded/i,
  /monthly budget/i,
  /\bquota\b/i,
  /requires more credits/i,
  /insufficient (?:credits?|funds|quota)/i,
  /out of usage/i,
  /openrouter_workspace_budget/,
  /openrouter_credits/
]

export function isUsageLimit(text) {
  if (typeof text !== 'string' || !text) {
    return false
  }
  return USAGE_LIMIT_PATTERNS.some((pattern) => pattern.test(text))
}

/** Join every human-readable error field a signal may carry. */
function signalText(signal = {}) {
  return [
    signal.errorMessage,
    signal.reason,
    signal.body,
    signal.lastError,
    signal.lastFailure,
    signal.result
  ]
    .filter((value) => typeof value === 'string' && value)
    .join('\n')
}

/**
 * Classify one normalized failed-state signal.
 *
 * Precedence (a failure can match more than one case):
 *   usage-limit > provider-error > worker-failure.
 * Returns one of FAILED_STATE_CASES or null for a clean stop.
 */
export function classifyFailure(signal = {}) {
  const text = signalText(signal)
  const turnFailure =
    signal.stopReason === 'error' ||
    signal.failureKind === 'providerResponseFailed' ||
    signal.provenance === 'turn_failure'
  const workerFailed =
    signal.state === 'failed' ||
    signal.outcome === 'failed' ||
    signal.status === 'failed' ||
    signal.terminationReason === 'failed'
  if (!text && !turnFailure && !workerFailed) {
    return null
  }
  if (isUsageLimit(text)) {
    return 'usage-limit'
  }
  if (turnFailure) {
    return 'provider-error'
  }
  if (workerFailed) {
    return 'worker-failure'
  }
  return null
}

function toIso(at) {
  if (at === undefined || at === null) {
    return null
  }
  if (typeof at === 'number') {
    return new Date(at).toISOString()
  }
  const parsed = new Date(at)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/** UTC calendar day for a timestamp, matching how startedAt dates are written. */
export function dateFrom(at) {
  const iso = toIso(at)
  return iso ? iso.slice(0, 10) : null
}

/** The bot handle encoded in a pi session directory: ...-.orca-bots-<handle>--. */
export function botHandleFromPath(file) {
  if (typeof file !== 'string') {
    return null
  }
  const match = file.match(/\.orca-bots-([a-z0-9-]+?)(?:--|\/|$)/i)
  return match ? match[1].toLowerCase() : null
}

/** Parse pi session JSONL text into failed-state signals. */
export function parsePiSessionText(text, { file = null } = {}) {
  const signals = []
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) {
      continue
    }
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    if (!entry || entry.type !== 'message') {
      continue
    }
    const message = entry.message || {}
    const failureCase = classifyFailure({
      stopReason: message.stopReason,
      errorMessage: message.errorMessage
    })
    if (!failureCase) {
      continue
    }
    const at = entry.timestamp ?? message.timestamp
    signals.push({
      source: 'pi-session',
      file,
      agentRef: botHandleFromPath(file),
      at: toIso(at),
      date: dateFrom(at),
      case: failureCase,
      stopReason: message.stopReason ?? null,
      evidence: message.errorMessage || `stopReason ${message.stopReason}`
    })
  }
  return signals
}

export function readPiSessionFailures(file) {
  return parsePiSessionText(readFileSync(file, 'utf8'), { file })
}

/** Walk a pi sessions root and parse every *.jsonl file. */
export function readPiSessionFailuresUnder(root) {
  const signals = []
  const walk = (dir) => {
    let entries
    try {
      entries = readdirSync(dir)
    } catch {
      return
    }
    for (const name of entries) {
      const path = join(dir, name)
      let info
      try {
        info = statSync(path)
      } catch {
        continue
      }
      if (info.isDirectory()) {
        walk(path)
      } else if (name.endsWith('.jsonl')) {
        try {
          signals.push(...readPiSessionFailures(path))
        } catch {
          /* unreadable session is not a failure */
        }
      }
    }
  }
  walk(root)
  return signals
}

/**
 * Map plain Orca rows (as returned by readOrcaFailedStates) into signals.
 * Kept pure so it can be tested without a database.
 */
export function parseOrcaFailureRows({
  dispatchRows = [],
  workerRows = [],
  providerRows = [],
  sessionCreators = {}
} = {}) {
  const signals = []
  for (const row of dispatchRows) {
    let failure = {}
    if (row.last_failure) {
      try {
        failure = JSON.parse(row.last_failure) || {}
      } catch {
        failure = { body: String(row.last_failure) }
      }
    }
    const at = failure.completedAt ?? row.completed_at ?? null
    const failureCase = classifyFailure({
      status: row.status,
      outcome: failure.outcome,
      ...failure,
      lastFailure: failure.body
    })
    if (!failureCase) {
      continue
    }
    const agentRefs = [
      row.creator_orca_session_id,
      row.assignee_orca_session_id,
      row.assignee_handle
    ].filter(Boolean)
    signals.push({
      source: 'orca-dispatch',
      dispatchId: row.id,
      agentRef: agentRefs[0] || row.id,
      agentRefs: agentRefs.length ? agentRefs : [row.id],
      at: toIso(at),
      date: dateFrom(at),
      case: failureCase,
      failureKind: failure.failureKind ?? null,
      provenance: failure.provenance ?? null,
      evidence: failure.body || failure.subject || row.last_failure || null
    })
  }
  for (const row of workerRows) {
    const failureCase = classifyFailure({ state: row.state, reason: row.reason })
    if (!failureCase) {
      continue
    }
    signals.push({
      source: 'orca-worker',
      dispatchId: row.dispatch_id,
      agentRef: row.source || row.dispatch_id,
      agentRefs: [row.source, row.dispatch_id].filter(Boolean),
      at: toIso(row.changed_at),
      date: dateFrom(row.changed_at),
      case: failureCase,
      model: row.model ?? null,
      evidence: row.reason || null
    })
  }
  for (const row of providerRows) {
    let entry = {}
    if (row.entry) {
      try {
        entry = JSON.parse(row.entry) || {}
      } catch {
        entry = {}
      }
    }
    const failureCase = classifyFailure({ state: entry.state, reason: entry.reason })
    if (!failureCase) {
      continue
    }
    // Provider failures record the worker's own session; link it back to the
    // creating session (the employee) through dispatch_contexts when known.
    const creator = entry.creator_orca_session_id || sessionCreators[entry.source] || null
    const agentRefs = [entry.source, creator, row.source].filter(Boolean)
    signals.push({
      source: 'orca-provider-failure',
      dispatchId: entry.dispatchId ?? row.source ?? null,
      agentRef: agentRefs[0] || null,
      agentRefs,
      at: toIso(row.changed_at),
      date: dateFrom(row.changed_at),
      case: failureCase,
      evidence: entry.reason || null
    })
  }
  return signals
}

/** Read failed states from Orca's orchestration database (read-only). */
export function readOrcaFailedStates(dbPath) {
  let DatabaseSync
  try {
    ;({ DatabaseSync } = require('node:sqlite'))
  } catch {
    throw new Error('node:sqlite is unavailable; cannot read the Orca orchestration database')
  }
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const dispatchRows = db
      .prepare(
        'SELECT id, assignee_orca_session_id, assignee_handle, creator_orca_session_id, status, last_failure, completed_at FROM dispatch_contexts WHERE status = ?'
      )
      .all('failed')
    const workerRows = db
      .prepare(
        'SELECT dispatch_id, source, state, changed_at, reason, model FROM worker_dock_facts WHERE state = ?'
      )
      .all('failed')
    const providerRows = db
      .prepare(
        "SELECT source, changed_at, entry FROM worker_dock_provider_failures WHERE json_extract(entry, '$.reason') IS NOT NULL"
      )
      .all()
    const creatorRows = db
      .prepare(
        'SELECT assignee_orca_session_id, creator_orca_session_id FROM dispatch_contexts WHERE assignee_orca_session_id IS NOT NULL AND creator_orca_session_id IS NOT NULL'
      )
      .all()
    const sessionCreators = {}
    for (const row of creatorRows) {
      sessionCreators[row.assignee_orca_session_id] = row.creator_orca_session_id
    }
    return parseOrcaFailureRows({ dispatchRows, workerRows, providerRows, sessionCreators })
  } finally {
    db.close()
  }
}

export function defaultPiSessionsDir() {
  return process.env.EPSILONKIT_PI_SESSIONS_DIR || join(homedir(), '.pi', 'agent', 'sessions')
}

export function defaultOrcaDb() {
  return process.env.EPSILONKIT_ORCA_DB || join(homedir(), '.config', 'orca', 'orchestration.db')
}

/**
 * Detect failed states from every reachable source. Missing sources are
 * reported rather than treated as "no failures".
 */
export function detectFailedStates({
  piSessionsDir = defaultPiSessionsDir(),
  orcaDb = defaultOrcaDb(),
  since = null
} = {}) {
  const signals = []
  const gaps = []
  if (piSessionsDir && existsSync(piSessionsDir)) {
    signals.push(...readPiSessionFailuresUnder(piSessionsDir))
  } else {
    gaps.push({ source: 'pi-session', path: piSessionsDir, reason: 'not-found' })
  }
  if (orcaDb && existsSync(orcaDb)) {
    try {
      signals.push(...readOrcaFailedStates(orcaDb))
    } catch (error) {
      gaps.push({ source: 'orca-db', path: orcaDb, reason: error.message })
    }
  } else {
    gaps.push({ source: 'orca-db', path: orcaDb, reason: 'not-found' })
  }
  const filtered = since
    ? signals.filter((signal) => !signal.date || signal.date >= since)
    : signals
  return { signals: filtered, gaps }
}

/** Resolve a signal's agentRef to an employee id: id, Orca bot UUID, orcaName, legacy handle or a stored Orca session id. Accepts one ref or a list of candidates. */
export function resolveEmployeeId(data, ref) {
  const refs = Array.isArray(ref) ? ref : [ref]
  for (const candidateRef of refs) {
    if (!candidateRef) {
      continue
    }
    const value = String(candidateRef)
    const employee = (data.employees || []).find(
      (candidate) =>
        candidate.id === value ||
        candidate.bot === value ||
        candidate.legacyBot === value ||
        candidate.orcaName === value ||
        (candidate.orcaName && candidate.orcaName.toLowerCase() === value.toLowerCase()) ||
        (Array.isArray(candidate.orcaSessionIds) && candidate.orcaSessionIds.includes(value))
    )
    if (employee) {
      return employee.id
    }
  }
  return null
}

/**
 * Record one sick day for an employee. Idempotent per calendar day: if the
 * employee already has a sick entry for the date, nothing is added and the
 * existing entry is returned. Validation and the event log are the existing
 * ones (addLeaveEntry validates; callers persist through mutate()).
 */
export function recordFailedStateLeave(
  data,
  employeeId,
  { date, case: failureCase, evidence = null, source = null } = {}
) {
  const employee = showEmployee(data, employeeId)
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    throw new Error(`date must be YYYY-MM-DD: ${date}`)
  }
  if (!FAILED_STATE_CASES.includes(failureCase)) {
    throw new Error(`unknown failed-state case: ${failureCase}`)
  }
  const existing = (employee.leave || []).find(
    (entry) => entry.type === 'sick' && entry.date === date
  )
  if (existing) {
    return {
      added: false,
      employeeId: employee.id,
      date,
      case: failureCase,
      entry: existing,
      reason: 'already-recorded',
      source,
      evidence
    }
  }
  const entry = addLeaveEntry(data, employee.id, { type: 'sick', date })
  return { added: true, employeeId: employee.id, date, case: failureCase, entry, source, evidence }
}

/**
 * Record every failed-state signal that resolves to an employee. Signals that
 * do not resolve are returned as `unresolved` instead of being dropped or
 * attributed to the wrong agent.
 */
export function recordDetectedFailures(
  data,
  signals,
  { resolveEmployee = resolveEmployeeId } = {}
) {
  const recorded = []
  const skipped = []
  const unresolved = []
  for (const signal of signals || []) {
    const failureCase = signal.case || classifyFailure(signal)
    if (!failureCase) {
      skipped.push({ signal, reason: 'not-a-failed-state' })
      continue
    }
    const employeeId =
      signal.employeeId || resolveEmployee(data, signal.agentRefs || signal.agentRef)
    if (!employeeId) {
      unresolved.push({ ...signal, case: failureCase })
      continue
    }
    const result = recordFailedStateLeave(data, employeeId, {
      date: signal.date,
      case: failureCase,
      evidence: signal.evidence,
      source: signal.source
    })
    if (result.added) {
      recorded.push(result)
    } else {
      skipped.push({ ...result, signal })
    }
  }
  return { recorded, skipped, unresolved }
}

/**
 * Detect and persist in one step. Persists through employees.mjs mutate(), so
 * the whole registry is re-validated and an auditable event is appended.
 */
export function sweepFailedStates(file, { signals, ...options } = {}) {
  const detected = signals ? { signals, gaps: [] } : detectFailedStates(options)
  const result = mutate(
    file,
    (data) => recordDetectedFailures(data, detected.signals, options),
    'employee.failed-state'
  )
  return { ...result, gaps: detected.gaps, detected: detected.signals.length }
}

function parseFlags(args) {
  const out = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('--')) {
      continue
    }
    const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    const next = args[i + 1]
    if (next === undefined || next.startsWith('--')) {
      out[key] = true
    } else {
      out[key] = next
      i++
    }
  }
  return out
}

async function main(argv) {
  const [command, ...rest] = argv
  if (command !== 'sweep') {
    console.error(
      'Usage: failed-state.mjs sweep [--file <employees.json>] [--employee <id>] [--signals <json>] [--pi-sessions <dir>] [--orca-db <path>] [--since YYYY-MM-DD] [--dry-run]'
    )
    process.exit(1)
  }
  const flags = parseFlags(rest)
  const file = flags.file ? resolve(flags.file) : undefined
  let signals = null
  if (typeof flags.signals === 'string') {
    signals = JSON.parse(readFileSync(flags.signals, 'utf8'))
  }
  const options = {
    piSessionsDir: typeof flags.piSessions === 'string' ? flags.piSessions : undefined,
    orcaDb: typeof flags.orcaDb === 'string' ? flags.orcaDb : undefined,
    since: typeof flags.since === 'string' ? flags.since : null,
    signals
  }
  if (flags.employee) {
    options.resolveEmployee = () => flags.employee
  }
  if (flags.dryRun) {
    const detected = signals ? { signals, gaps: [] } : detectFailedStates(options)
    console.log(JSON.stringify(detected, null, 2))
    return
  }
  const result = file ? sweepFailedStates(file, options) : sweepFailedStates(undefined, options)
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] && process.argv[1].endsWith('failed-state.mjs')) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
