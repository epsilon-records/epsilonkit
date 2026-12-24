#!/usr/bin/env node
// Shared EpsilonKit approval gate (RSI programme item 897).
//
// This is an API contract, not a store and not a UI. It defines:
//   - the request types and evidence a gated request must carry;
//   - the reviewer and expiry fields;
//   - the transition rules (pending -> approved | rejected | expired);
//   - the exact-match rule that refuses destructive changes without an
//     explicit approval for that exact request; and
//   - two ports it calls into, so EpsilonKit has one gate and no second
//     approval channel:
//
// ARCHIVE PORT (system of record; the real client lives only in
// archive-client.mjs and maps this port onto /api/archive/v1 from item 749,
// epsilon-infrastructure audit_archive/openapi.json):
//   archive.append(record)            append-only (POST /ingest); returns the
//                                     stored record; never updates/deletes
//   archive.get(kind, id)             one record or null
//   archive.list({kind, requestId})   records, oldest first
//   archive.head()                    {seq, hash} for tamper checks
//   The API only ever calls append(); it never edits or deletes. Decisions are
//   append-only records, so a rejection or an expiry cannot be rewritten in
//   place. Item 797 (production deploy) is not done, so the real client is not
//   enabled yet; tests use the in-memory reference archive below.
//
// CHANNEL PORT (the approval channel; Orca items needs-you / --ask plus
// orchestration decision_gate):
//   channel.ask(request)              publish the gated request for review
//   channel.readDecision(requestId)   {decision, reviewer, note} or null
//
// The reference archive below is an in-memory test double, not a production
// store. The Orca channel adapter is the smallest caller wired end to end.
import { createHash } from 'node:crypto';

export const SCHEMA_VERSION = 1;
export const ARCHIVE_RECORD_KINDS = ['request', 'decision', 'reminder', 'expiry'];
export const REQUEST_TYPES = ['destructive-change', 'key-rotation', 'legal-contract', 'strategic-decision', 'standard'];
export const DESTRUCTIVE_KINDS = ['deletion', 'force-push', 'data-drop', 'production-migration', 'key-rotation'];
export const CHANGE_KINDS = [...DESTRUCTIVE_KINDS, 'spend', 'spend-above-limit', 'standard'];
export const STATUSES = ['pending', 'approved', 'rejected', 'expired'];
export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'];
export const DEFAULT_SPEND_LIMIT_USD = 10000;
export const DEFAULT_TTL_HOURS = 72;
export const DEFAULT_REMINDER_LEAD_HOURS = 24;
export const GENESIS_HASH = '0'.repeat(64);
export const ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

// ---------------------------------------------------------------------------
// Hashing helpers: change identity and the archive's own hash chain.
// ---------------------------------------------------------------------------

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

export function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex');
}

export function toIso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`invalid timestamp: ${value}`);
  return date.toISOString();
}

export function addHours(date, hours) {
  return new Date(new Date(date).getTime() + Number(hours) * 3600 * 1000);
}

/** The exact change an approval is bound to: kind, target, description, amount. */
export function changeFingerprint(change) {
  return sha256(canonicalJson({
    kind: change?.kind ?? null,
    target: change?.target ?? null,
    description: change?.description ?? null,
    amountUsd: change?.amountUsd ?? null,
  }));
}

/** Destructive kinds, key rotation, and spend above the configured limit. */
export function isDestructive(change, { spendLimitUsd = DEFAULT_SPEND_LIMIT_USD } = {}) {
  if (!change || typeof change !== 'object') return false;
  if (change.destructive === true) return true;
  const kind = String(change.kind || '').toLowerCase();
  if (kind === 'key-rotation' || DESTRUCTIVE_KINDS.includes(kind)) return true;
  if (kind === 'spend-above-limit') return true;
  if (kind === 'spend') {
    const amount = Number(change.amountUsd);
    return Number.isFinite(amount) && amount > Number(spendLimitUsd);
  }
  return false;
}

export function archiveRecordHash(record) {
  const { hash, ...rest } = record;
  return sha256(canonicalJson(rest));
}

// ---------------------------------------------------------------------------
// Validation: request, decision and lifecycle records.
// ---------------------------------------------------------------------------

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isIso(value) {
  if (typeof value !== 'string') return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString() === value;
}

export function validateEvidenceLink(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'http:' || url.protocol === 'https:';
}

export function validateChange(change, { label = 'change' } = {}) {
  const errors = [];
  if (!change || typeof change !== 'object' || Array.isArray(change)) return [`${label} must be an object`];
  for (const key of Object.keys(change)) {
    if (!['kind', 'description', 'target', 'amountUsd', 'destructive'].includes(key)) errors.push(`${label} has unknown field ${key}`);
  }
  if (!isNonEmptyString(change.kind)) errors.push(`${label}.kind is required`);
  else if (!CHANGE_KINDS.includes(String(change.kind).toLowerCase())) errors.push(`${label}.kind must be one of ${CHANGE_KINDS.join(', ')}`);
  if (!isNonEmptyString(change.description)) errors.push(`${label}.description is required`);
  if (!isNonEmptyString(change.target)) errors.push(`${label}.target is required`);
  if (change.amountUsd !== undefined && change.amountUsd !== null) {
    if (typeof change.amountUsd !== 'number' || !Number.isFinite(change.amountUsd) || change.amountUsd < 0) errors.push(`${label}.amountUsd must be a non-negative number`);
  }
  return errors;
}

/** Validate the record submitted for review (the contract surface). */
export function validateRequestInput(input) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['request must be an object'];
  const allowed = [
    'requestId', 'requestType', 'title', 'summary', 'ticket', 'change', 'risk', 'why',
    'whatChanges', 'blastRadius', 'rollback', 'evidenceLinks', 'requestedBy', 'reviewers',
    'createdAt', 'expiresAt', 'ttlHours', 'supersedes', 'notes',
  ];
  for (const key of Object.keys(input)) if (!allowed.includes(key)) errors.push(`request has unknown field ${key}`);
  if (!ID_RE.test(input.requestId || '')) errors.push(`invalid requestId: ${input.requestId}`);
  if (!REQUEST_TYPES.includes(input.requestType)) errors.push(`requestType must be one of ${REQUEST_TYPES.join(', ')}`);
  if (!isNonEmptyString(input.title)) errors.push('title is required');
  errors.push(...validateChange(input.change, { label: 'change' }));
  if (input.risk !== undefined && !RISK_LEVELS.includes(input.risk)) errors.push(`risk must be one of ${RISK_LEVELS.join(', ')}`);
  for (const field of ['why', 'whatChanges', 'blastRadius', 'rollback']) {
    if (!isNonEmptyString(input[field])) errors.push(`${field} is required evidence`);
  }
  if (!Array.isArray(input.evidenceLinks) || input.evidenceLinks.length === 0) errors.push('evidenceLinks must list at least one link');
  else input.evidenceLinks.forEach((link, index) => { if (!validateEvidenceLink(link)) errors.push(`evidenceLinks[${index}] must be an absolute http(s) URL`); });
  if (!isNonEmptyString(input.requestedBy)) errors.push('requestedBy is required');
  if (!Array.isArray(input.reviewers) || input.reviewers.length === 0) errors.push('reviewers must name at least one reviewer');
  else if (!input.reviewers.every(isNonEmptyString)) errors.push('reviewers entries must be names');
  else if (new Set(input.reviewers).size !== input.reviewers.length) errors.push('reviewers must be unique');
  if (input.createdAt !== undefined && !isIso(input.createdAt)) errors.push('createdAt must be an ISO timestamp');
  if (input.expiresAt !== undefined && !isIso(input.expiresAt)) errors.push('expiresAt must be an ISO timestamp');
  if (input.supersedes !== undefined && input.supersedes !== null && !ID_RE.test(input.supersedes)) errors.push('supersedes must reference a request id');
  return errors;
}

export function validateArchiveRecord(record) {
  const errors = [];
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['archive record must be an object'];
  if (!ARCHIVE_RECORD_KINDS.includes(record.kind)) return [`archive record kind must be one of ${ARCHIVE_RECORD_KINDS.join(', ')}`];
  if (typeof record.seq !== 'number' || !Number.isInteger(record.seq) || record.seq < 1) errors.push('archive record seq must be a positive integer');
  if (typeof record.prevHash !== 'string' || !/^[0-9a-f]{64}$/.test(record.prevHash)) errors.push('archive record prevHash must be a sha256 hex string');
  if (typeof record.hash !== 'string' || !/^[0-9a-f]{64}$/.test(record.hash)) errors.push('archive record hash must be a sha256 hex string');
  if (record.hash !== archiveRecordHash(record)) errors.push('archive record hash mismatch');
  if (!isIso(record.at)) errors.push('archive record at must be an ISO timestamp');
  if (record.requestId !== undefined && !ID_RE.test(record.requestId || '')) errors.push(`invalid requestId: ${record.requestId}`);
  if (record.kind === 'decision') {
    if (!['approved', 'rejected'].includes(record.decision)) errors.push('decision must be approved or rejected');
    if (!isNonEmptyString(record.reviewer)) errors.push('decision.reviewer is required');
    if (!/^[0-9a-f]{64}$/.test(record.changeFingerprint || '')) errors.push('decision.changeFingerprint must be a sha256 hex string');
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Reference archive (in-memory test double; the real one is owned by 749/796/797).
// ---------------------------------------------------------------------------

/**
 * In-memory append-only archive used by the tests and as the shape reference
 * for the real archive adapter. It enforces the same rules the API relies on:
 * records are frozen, seq is monotonic, every record chains to the last, and
 * there is no update or delete method.
 */
export function createMemoryArchive() {
  const records = [];
  let seq = 0;
  let head = GENESIS_HASH;
  const clone = (value) => (value === null || value === undefined ? value : JSON.parse(JSON.stringify(value)));
  return {
    async append(record) {
      const at = record.at || new Date().toISOString();
      const entry = { ...clone(record), kind: record.kind, seq: seq + 1, prevHash: head, at };
      entry.hash = archiveRecordHash(entry);
      seq = entry.seq;
      head = entry.hash;
      records.push(entry);
      return clone(entry);
    },
    async get(kind, id) {
      const found = records.find((record) => record.kind === kind && (record.requestId === id || record.id === id));
      return found ? clone(found) : null;
    },
    async list({ kind = null, requestId = null } = {}) {
      return records
        .filter((record) => (kind ? record.kind === kind : true) && (requestId ? record.requestId === requestId : true))
        .map(clone);
    },
    async head() { return { seq, head }; },
    // Not part of the archive port: a test hook to prove append-only behaviour.
    _raw() { return records.map(clone); },
  };
}

// ---------------------------------------------------------------------------
// Request lifecycle (all reads/writes go through the archive port).
// ---------------------------------------------------------------------------

function decisionRecordFor(record) {
  return record.kind === 'decision';
}

/**
 * Compute the current status of a request from the append-only records:
 * the last decision wins; otherwise an expiry record or a past expiresAt means
 * expired; otherwise pending.
 */
export async function resolveRequest(archive, requestId, { now = new Date() } = {}) {
  const request = await archive.get('request', requestId);
  if (!request) return null;
  const [decisions, expiries] = await Promise.all([
    archive.list({ kind: 'decision', requestId }),
    archive.list({ kind: 'expiry', requestId }),
  ]);
  const terminal = decisions.filter(decisionRecordFor).at(-1);
  if (terminal) {
    return { ...request, status: terminal.decision, decision: terminal, decisions };
  }
  const at = new Date(now).getTime();
  if (expiries.length > 0 || Date.parse(request.expiresAt) <= at) {
    return { ...request, status: 'expired', decision: null, expiredAt: expiries.at(-1)?.at ?? request.expiresAt, decisions };
  }
  return { ...request, status: 'pending', decision: null, decisions };
}

export async function listRequests(archive, { status = null, now = new Date() } = {}) {
  const requests = await archive.list({ kind: 'request' });
  const resolved = await Promise.all(requests.map((request) => resolveRequest(archive, request.requestId, { now })));
  return status ? resolved.filter((request) => request.status === status) : resolved;
}

/**
 * Submit a gated request with its evidence. Writes the request to the archive
 * and, when a channel is supplied, publishes it for review. Never overwrites an
 * existing request id.
 */
export async function submitRequest(archive, input, { now = new Date(), channel = null } = {}) {
  const errors = validateRequestInput(input);
  if (errors.length) throw new Error(`invalid approval request:\n- ${errors.join('\n- ')}`);
  const existing = await archive.get('request', input.requestId);
  if (existing) throw new Error(`approval request already exists: ${input.requestId}`);
  const createdAt = toIso(input.createdAt || now);
  const expiresAt = toIso(input.expiresAt || addHours(createdAt, input.ttlHours ?? DEFAULT_TTL_HOURS));
  if (Date.parse(expiresAt) <= Date.parse(createdAt)) throw new Error('expiresAt must be after createdAt');
  const risk = input.risk || (isDestructive(input.change) ? 'high' : 'medium');
  if (isDestructive(input.change) && risk === 'low') throw new Error('a destructive request cannot be low risk');
  const record = {
    kind: 'request',
    requestId: input.requestId,
    requestType: input.requestType,
    title: input.title,
    ...(input.summary ? { summary: input.summary } : {}),
    ...(input.ticket ? { ticket: input.ticket } : {}),
    change: input.change,
    changeFingerprint: changeFingerprint(input.change),
    risk,
    why: input.why,
    whatChanges: input.whatChanges,
    blastRadius: input.blastRadius,
    rollback: input.rollback,
    evidenceLinks: input.evidenceLinks,
    requestedBy: input.requestedBy,
    reviewers: input.reviewers,
    createdAt,
    expiresAt,
    ...(input.supersedes ? { supersedes: input.supersedes } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    at: createdAt,
  };
  await archive.append(record);
  if (channel?.ask) await channel.ask(record);
  return resolveRequest(archive, input.requestId, { now });
}

/**
 * Record an explicit approve or reject, append-only.
 *
 * Transition rules enforced here, on top of the archive's own append-only
 * guarantee:
 *   - only a pending request may be decided;
 *   - an expired or past-expiry request can never be approved;
 *   - the reviewer must be one of the named reviewers;
 *   - a rejection or expiry is replaced only by a new request (supersedes).
 */
export async function recordDecision(archive, { requestId, decision, reviewer, note = null }, { now = new Date(), channel = null } = {}) {
  if (!['approved', 'rejected'].includes(decision)) throw new Error(`decision must be approved or rejected, got ${decision}`);
  const request = await resolveRequest(archive, requestId, { now });
  if (!request) throw new Error(`approval request not found: ${requestId}`);
  if (request.status !== 'pending') {
    throw new Error(`request ${requestId} is ${request.status}; a ${decision} cannot override it in place - submit a new request`);
  }
  if (Date.parse(request.expiresAt) <= new Date(now).getTime()) {
    throw new Error(`request ${requestId} expired at ${request.expiresAt} and can no longer be ${decision}`);
  }
  if (!request.reviewers.includes(reviewer)) throw new Error(`reviewer ${reviewer} is not named on request ${requestId}`);
  const record = {
    kind: 'decision',
    requestId,
    decision,
    reviewer,
    note: note === undefined ? null : note,
    changeFingerprint: request.changeFingerprint,
    at: toIso(now),
  };
  await archive.append(record);
  if (channel?.publish) await channel.publish(record, request);
  return resolveRequest(archive, requestId, { now });
}

// ---------------------------------------------------------------------------
// Expiry and reminders (the scheduled job calls runMaintenance).
// ---------------------------------------------------------------------------

/** Pending requests inside the reminder window with no matching reminder yet. */
export async function dueReminders(archive, { now = new Date(), leadHours = DEFAULT_REMINDER_LEAD_HOURS } = {}) {
  const pending = await listRequests(archive, { status: 'pending', now });
  const at = new Date(now).getTime();
  const lead = Number(leadHours) * 3600 * 1000;
  const due = [];
  for (const request of pending) {
    const expiry = Date.parse(request.expiresAt);
    if (expiry <= at || expiry - lead > at) continue;
    const reminders = await archive.list({ kind: 'reminder', requestId: request.requestId });
    if (reminders.some((reminder) => Number(reminder.leadHours) === Number(leadHours))) continue;
    due.push(request);
  }
  return due;
}

/**
 * Requests whose expiry has passed and that have no decision and no expiry
 * record yet. Derived from the raw request records rather than resolved
 * status, because resolveRequest already reports past-expiry as expired.
 */
export async function expiredPending(archive, { now = new Date() } = {}) {
  const requests = await archive.list({ kind: 'request' });
  const at = new Date(now).getTime();
  const out = [];
  for (const request of requests) {
    if (Date.parse(request.expiresAt) > at) continue;
    const [decisions, expiries] = await Promise.all([
      archive.list({ kind: 'decision', requestId: request.requestId }),
      archive.list({ kind: 'expiry', requestId: request.requestId }),
    ]);
    if (decisions.length === 0 && expiries.length === 0) out.push(request);
  }
  return out;
}

/**
 * Scheduled job body: mark past-expiry requests expired and fire reminders.
 * Every write is an append to the archive; `notify` is an optional callback so
 * the caller decides how a reminder reaches the reviewer.
 */
export async function runMaintenance(archive, { now = new Date(), leadHours = DEFAULT_REMINDER_LEAD_HOURS, notify = null, channel = null } = {}) {
  const expired = await expiredPending(archive, { now });
  for (const request of expired) {
    await archive.append({ kind: 'expiry', requestId: request.requestId, expiresAt: request.expiresAt, at: toIso(now) });
  }
  const reminders = await dueReminders(archive, { now, leadHours });
  for (const request of reminders) {
    await archive.append({ kind: 'reminder', requestId: request.requestId, leadHours: Number(leadHours), expiresAt: request.expiresAt, at: toIso(now) });
    if (notify) await notify(request, { leadHours: Number(leadHours) });
    if (channel?.remind) await channel.remind(request, { leadHours: Number(leadHours) });
  }
  const head = await archive.head();
  return {
    at: toIso(now),
    leadHours: Number(leadHours),
    expired: expired.map((request) => request.requestId),
    reminded: reminders.map((request) => request.requestId),
    archive: head,
  };
}

// ---------------------------------------------------------------------------
// The gate: destructive changes need an exact, explicit approval.
// ---------------------------------------------------------------------------

export class GateRefusedError extends Error {
  constructor(result) {
    super(`destructive change refused: ${result.reasons.join('; ')}`);
    this.name = 'GateRefusedError';
    this.result = result;
  }
}

/**
 * Decide whether a change may proceed.
 *   - non-destructive changes pass;
 *   - destructive changes need an approved request whose change fingerprint
 *     matches this change exactly and which has not expired.
 */
export async function evaluateGate(archive, change, { approvalRequestId = null, now = new Date(), spendLimitUsd = DEFAULT_SPEND_LIMIT_USD } = {}) {
  const destructive = isDestructive(change, { spendLimitUsd });
  const fingerprint = changeFingerprint(change);
  if (!destructive) return { allowed: true, destructive: false, changeFingerprint: fingerprint, approvalRequestId, reasons: [] };
  if (!approvalRequestId) {
    return {
      allowed: false,
      destructive: true,
      changeFingerprint: fingerprint,
      approvalRequestId: null,
      reasons: ['destructive change requires an explicit approval for this exact request'],
    };
  }
  const request = await resolveRequest(archive, approvalRequestId, { now });
  if (!request) {
    return { allowed: false, destructive: true, changeFingerprint: fingerprint, approvalRequestId, reasons: [`approval request not found: ${approvalRequestId}`] };
  }
  const reasons = [];
  if (request.status !== 'approved' || request.decision?.decision !== 'approved') reasons.push(`approval request ${approvalRequestId} is ${request.status}, not approved`);
  if (Date.parse(request.expiresAt) <= new Date(now).getTime()) reasons.push(`approval request ${approvalRequestId} expired at ${request.expiresAt}`);
  if (request.changeFingerprint !== fingerprint) reasons.push('approval was granted for a different change (change fingerprint mismatch)');
  return { allowed: reasons.length === 0, destructive: true, changeFingerprint: fingerprint, approvalRequestId, request, reasons };
}

export async function assertGateAllowed(archive, change, options = {}) {
  const result = await evaluateGate(archive, change, options);
  if (!result.allowed) throw new GateRefusedError(result);
  return result;
}

// ---------------------------------------------------------------------------
// Orca channel adapter (needs-you / --ask + orchestration decision_gate).
// ---------------------------------------------------------------------------

function defaultAskArgs(request) {
  const evidence = [
    `type: ${request.requestType}`,
    `change: ${request.change.kind} -> ${request.change.target}`,
    `why: ${request.why}`,
    `blast radius: ${request.blastRadius}`,
    `rollback: ${request.rollback}`,
    `expires: ${request.expiresAt}`,
    `reviewers: ${request.reviewers.join(', ')}`,
    `evidence: ${request.evidenceLinks.join(' ')}`,
  ].join('\n');
  return ['item', 'needs-you', '--ask', '--title', request.title, '--body', evidence];
}

/**
 * Map the gate's channel port onto Today's approval channel: an Orca
 * `needs-you --ask` item plus the orchestration `decision_gate` reply. `run` is
 * injected so callers control the Orca connection (and tests stay offline).
 */
export function createOrcaChannel({ run, askArgs = defaultAskArgs } = {}) {
  if (typeof run !== 'function') throw new Error('createOrcaChannel needs a run(command, args) function');
  return {
    async ask(request) {
      return run('orca', askArgs(request));
    },
    async readDecision(requestId) {
      const result = await run('orca', ['orchestration', 'check', '--json']);
      const text = typeof result === 'string' ? result : result?.stdout ?? '';
      for (const line of text.split('\n')) {
        if (!line.trim()) continue;
        let entry;
        try { entry = JSON.parse(line); } catch { continue; }
        if (entry?.item !== requestId && entry?.requestId !== requestId) continue;
        if (entry.decision === 'approved' || entry.decision === 'rejected') {
          return { decision: entry.decision, reviewer: entry.reviewer ?? entry.by ?? null, note: entry.note ?? null };
        }
      }
      return null;
    },
    async publish(record) {
      // A decision is already visible through decision_gate; publishing is a
      // no-op unless a caller supplies a different transport.
      return record;
    },
  };
}

/** Read the channel's decision and record it, proving the end-to-end path. */
export async function approveViaChannel(archive, requestId, { channel, now = new Date() } = {}) {
  if (!channel?.readDecision) throw new Error('approveViaChannel needs a channel with readDecision');
  const decision = await channel.readDecision(requestId);
  if (!decision) return { recorded: false, reason: 'no-decision-yet', requestId };
  const request = await recordDecision(archive, { requestId, ...decision }, { now, channel });
  return { recorded: true, request };
}
