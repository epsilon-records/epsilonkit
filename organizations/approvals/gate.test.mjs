import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GateRefusedError, addHours, archiveRecordHash, assertGateAllowed, approveViaChannel,
  changeFingerprint, createMemoryArchive, createOrcaChannel, dueReminders, evaluateGate,
  expiredPending, isDestructive, listRequests, recordDecision, resolveRequest,
  runMaintenance, submitRequest, validateArchiveRecord, validateRequestInput,
} from './gate.mjs';

const T0 = new Date('2026-12-24T00:00:00.000Z');

function input(overrides = {}) {
  const change = overrides.change || { kind: 'standard', description: 'Ship the approval gate', target: 'organizations/approvals' };
  return {
    requestId: 'approval-gate',
    requestType: 'standard',
    title: 'Ship the approval gate',
    change,
    why: 'Risky changes need an explicit, named approval before they proceed.',
    whatChanges: 'Adds the shared gate API and gate tests.',
    blastRadius: 'Reviewers only; no production runtime or data is touched.',
    rollback: 'Revert the branch; nothing is migrated.',
    evidenceLinks: ['https://github.com/epsilon-records/epsilonkit/pull/1'],
    requestedBy: 'octavia-sterling',
    reviewers: ['octavia-sterling', 'nate-houk'],
    ...overrides,
  };
}

function fakeChannel() {
  const asked = [];
  const published = [];
  return {
    asked, published,
    async ask(request) { asked.push(request); return { ok: true }; },
    async publish(record) { published.push(record); return record; },
    async readDecision() { return null; },
  };
}

// Point 1: gated request with evidence --------------------------------------
test('a gated request with evidence lands pending with an expiry and named reviewers', async () => {
  const archive = createMemoryArchive();
  const channel = fakeChannel();
  const request = await submitRequest(archive, input({ change: { kind: 'key-rotation', description: 'Rotate the deploy key', target: 'prod/deploy-key' }, requestType: 'key-rotation' }), { now: T0, channel });
  assert.equal(request.status, 'pending');
  assert.equal(request.decision, null);
  assert.deepEqual(request.reviewers, ['octavia-sterling', 'nate-houk']);
  assert.equal(request.expiresAt, addHours(T0, 72).toISOString());
  assert.equal(request.changeFingerprint, changeFingerprint(request.change));
  for (const field of ['why', 'whatChanges', 'blastRadius', 'rollback']) assert.ok(request[field]);
  assert.equal(request.evidenceLinks.length, 1);
  // the request was written to the archive and published to the channel
  assert.equal((await archive.list({ kind: 'request' })).length, 1);
  assert.equal(channel.asked.length, 1);
  assert.equal(channel.asked[0].requestId, 'approval-gate');
});

test('evidence, reviewers and known fields are required', () => {
  assert.ok(validateRequestInput(input({ why: '' })).some((error) => error.includes('why')));
  assert.ok(validateRequestInput(input({ evidenceLinks: [] })).some((error) => error.includes('evidenceLinks')));
  assert.ok(validateRequestInput(input({ evidenceLinks: ['not-a-url'] })).some((error) => error.includes('http')));
  assert.ok(validateRequestInput(input({ reviewers: [] })).some((error) => error.includes('reviewers')));
  assert.ok(validateRequestInput(input({ reviewers: ['a', 'a'] })).some((error) => error.includes('unique')));
  assert.ok(validateRequestInput(input({ surprise: true })).some((error) => error.includes('unknown field')));
  assert.ok(validateRequestInput(input({ requestType: 'anything-goes' })).some((error) => error.includes('requestType')));
});

test('a duplicate request id is refused', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input(), { now: T0 });
  await assert.rejects(() => submitRequest(archive, input({ title: 'Again' }), { now: T0 }), /already exists/);
});

// Point 2: append-only approve/reject ---------------------------------------
test('approve and reject are append-only and cannot be overridden in place', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'approve-me' }), { now: T0 });
  const channel = fakeChannel();
  const approved = await recordDecision(archive, { requestId: 'approve-me', decision: 'approved', reviewer: 'nate-houk', note: 'looks good' }, { now: T0, channel });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.decision.reviewer, 'nate-houk');
  assert.equal(channel.published.length, 1);

  await assert.rejects(() => recordDecision(archive, { requestId: 'approve-me', decision: 'rejected', reviewer: 'nate-houk' }, { now: T0 }), /cannot override it in place/);
  await assert.rejects(() => recordDecision(archive, { requestId: 'approve-me', decision: 'approved', reviewer: 'nate-houk' }, { now: T0 }), /cannot override it in place/);

  const decisions = await archive.list({ kind: 'decision', requestId: 'approve-me' });
  assert.equal(decisions.length, 1);
  assert.equal(decisions[0].decision, 'approved');
  // the archive has no edit or delete surface
  assert.equal(typeof archive.update, 'undefined');
  assert.equal(typeof archive.delete, 'undefined');
  // mutating a returned record cannot rewrite the archive copy
  const fromArchive = await archive.get('request', 'approve-me');
  fromArchive.reviewers.push('intruder');
  const reread = await archive.get('request', 'approve-me');
  assert.deepEqual(reread.reviewers, ['octavia-sterling', 'nate-houk']);
});

test('the archive is a verifiable hash chain', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'chained' }), { now: T0 });
  await recordDecision(archive, { requestId: 'chained', decision: 'rejected', reviewer: 'octavia-sterling' }, { now: T0 });
  const records = archive._raw();
  assert.equal(records.length, 2);
  assert.equal(records[0].prevHash, '0'.repeat(64));
  assert.equal(records[1].prevHash, records[0].hash);
  assert.equal(records[1].hash, archiveRecordHash(records[1]));
  assert.deepEqual(await archive.head(), { seq: 2, head: records[1].hash });
  assert.deepEqual(validateArchiveRecord(records[1]), []);
  const tampered = { ...records[1], note: 'changed' };
  assert.notEqual(tampered.hash, archiveRecordHash(tampered));
});

test('a rejection is replaced only by a new request that supersedes it', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'original' }), { now: T0 });
  await recordDecision(archive, { requestId: 'original', decision: 'rejected', reviewer: 'nate-houk', note: 'too risky' }, { now: T0 });
  assert.equal((await resolveRequest(archive, 'original', { now: T0 })).status, 'rejected');
  await assert.rejects(() => recordDecision(archive, { requestId: 'original', decision: 'approved', reviewer: 'nate-houk' }, { now: T0 }), /cannot override/);

  const replacement = await submitRequest(archive, input({ requestId: 'replacement', supersedes: 'original' }), { now: T0 });
  assert.equal(replacement.status, 'pending');
  assert.equal(replacement.supersedes, 'original');
  const original = await resolveRequest(archive, 'original', { now: T0 });
  assert.equal(original.status, 'rejected');
  assert.equal(original.decision.note, 'too risky');
});

// Point 3: expiry and reminders ---------------------------------------------
test('reminders fire before expiry and expiry blocks any later approval', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'expiring', ttlHours: 48 }), { now: T0 });
  const expiry = Date.parse((await resolveRequest(archive, 'expiring', { now: T0 })).expiresAt);
  const insideWindow = new Date(expiry - 3600 * 1000);

  assert.deepEqual((await dueReminders(archive, { now: T0, leadHours: 24 })).map((request) => request.requestId), []);
  assert.deepEqual((await dueReminders(archive, { now: insideWindow, leadHours: 24 })).map((request) => request.requestId), ['expiring']);

  const maintenance = await runMaintenance(archive, { now: insideWindow, leadHours: 24 });
  assert.deepEqual(maintenance.reminded, ['expiring']);
  assert.deepEqual((await archive.list({ kind: 'reminder', requestId: 'expiring' })).map((record) => record.leadHours), [24]);
  // idempotent: a second run does not remind again
  assert.deepEqual((await runMaintenance(archive, { now: insideWindow, leadHours: 24 })).reminded, []);

  const afterExpiry = new Date(expiry + 1000);
  assert.deepEqual((await expiredPending(archive, { now: afterExpiry })).map((request) => request.requestId), ['expiring']);
  const expiredRun = await runMaintenance(archive, { now: afterExpiry, leadHours: 24 });
  assert.deepEqual(expiredRun.expired, ['expiring']);
  assert.equal((await resolveRequest(archive, 'expiring', { now: afterExpiry })).status, 'expired');
  assert.equal((await archive.list({ kind: 'expiry', requestId: 'expiring' })).length, 1);
  await assert.rejects(() => recordDecision(archive, { requestId: 'expiring', decision: 'approved', reviewer: 'nate-houk' }, { now: afterExpiry }), /expired/);
});

test('the maintenance job notifies and audits each action once', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'job' }), { now: T0 });
  const expiry = Date.parse((await resolveRequest(archive, 'job', { now: T0 })).expiresAt);
  const notified = [];
  const first = await runMaintenance(archive, { now: new Date(expiry - 3600 * 1000), leadHours: 24, notify: (request) => notified.push(request.requestId) });
  assert.deepEqual(first.reminded, ['job']);
  assert.deepEqual(notified, ['job']);
  const second = await runMaintenance(archive, { now: new Date(expiry + 1000), leadHours: 24 });
  assert.deepEqual(second.expired, ['job']);
  const kinds = archive._raw().map((record) => record.kind);
  assert.deepEqual(kinds, ['request', 'reminder', 'expiry']);
});

test('the maintenance entry point refuses to invent an archive', async () => {
  const { loadArchive } = await import('./maintenance.mjs');
  await assert.rejects(() => loadArchive(null), /no archive adapter configured/);
  await assert.rejects(() => loadArchive('/nonexistent/archive.mjs'), /import|Cannot find/i);
});

// Point 4: destructive changes refused without exact approval -----------------
test('destructive changes are refused without an explicit approval for the exact request', async () => {
  const archive = createMemoryArchive();
  const deletion = { kind: 'deletion', description: 'Drop the users table', target: 'prod/users' };
  assert.equal(isDestructive(deletion), true);

  const refused = await evaluateGate(archive, deletion, { now: T0 });
  assert.equal(refused.allowed, false);
  assert.match(refused.reasons[0], /explicit approval/);
  await assert.rejects(() => assertGateAllowed(archive, deletion, { now: T0 }), GateRefusedError);

  for (const kind of ['deletion', 'force-push', 'data-drop', 'production-migration', 'key-rotation']) {
    assert.equal((await evaluateGate(archive, { kind, description: `${kind} it`, target: 'prod/thing' }, { now: T0 })).allowed, false, kind);
  }

  await submitRequest(archive, input({ requestId: 'drop-users', requestType: 'destructive-change', change: deletion, risk: 'critical' }), { now: T0 });
  assert.equal((await evaluateGate(archive, deletion, { approvalRequestId: 'drop-users', now: T0 })).allowed, false, 'pending is not approval');
  await recordDecision(archive, { requestId: 'drop-users', decision: 'approved', reviewer: 'nate-houk' }, { now: T0 });

  const allowed = await evaluateGate(archive, deletion, { approvalRequestId: 'drop-users', now: T0 });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.changeFingerprint, (await resolveRequest(archive, 'drop-users', { now: T0 })).changeFingerprint);
  await assert.doesNotReject(() => assertGateAllowed(archive, deletion, { approvalRequestId: 'drop-users', now: T0 }));

  const other = { kind: 'deletion', description: 'Drop the payments table', target: 'prod/payments' };
  const mismatch = await evaluateGate(archive, other, { approvalRequestId: 'drop-users', now: T0 });
  assert.equal(mismatch.allowed, false);
  assert.ok(mismatch.reasons.some((reason) => reason.includes('fingerprint mismatch')));
});

test('spend above the limit is gated, below it is not', async () => {
  const archive = createMemoryArchive();
  const big = { kind: 'spend', description: 'Buy GPUs', target: 'vendor/gpu', amountUsd: 50000 };
  const small = { kind: 'spend', description: 'Buy cables', target: 'vendor/cables', amountUsd: 200 };
  assert.equal(isDestructive(big), true);
  assert.equal(isDestructive(small), false);
  assert.equal((await evaluateGate(archive, big, { now: T0 })).allowed, false);
  assert.equal((await evaluateGate(archive, small, { now: T0 })).allowed, true);
});

test('a non-destructive change passes without approval', async () => {
  const archive = createMemoryArchive();
  const result = await evaluateGate(archive, { kind: 'standard', description: 'Add a README', target: 'docs/readme' }, { now: T0 });
  assert.equal(result.allowed, true);
  assert.equal(result.destructive, false);
});

test('an approval no longer authorises a destructive change once it has expired', async () => {
  const archive = createMemoryArchive();
  const change = { kind: 'force-push', description: 'Force push main', target: 'origin/main' };
  await submitRequest(archive, input({ requestId: 'force-push-main', requestType: 'destructive-change', change, risk: 'critical', ttlHours: 1 }), { now: T0 });
  await recordDecision(archive, { requestId: 'force-push-main', decision: 'approved', reviewer: 'nate-houk' }, { now: T0 });
  assert.equal((await evaluateGate(archive, change, { approvalRequestId: 'force-push-main', now: T0 })).allowed, true);
  const late = await evaluateGate(archive, change, { approvalRequestId: 'force-push-main', now: addHours(T0, 2) });
  assert.equal(late.allowed, false);
  assert.ok(late.reasons.some((reason) => reason.includes('expired')));
});

test('key rotation is accepted as a request type and gated as destructive', async () => {
  const archive = createMemoryArchive();
  const change = { kind: 'key-rotation', description: 'Rotate the signing key', target: 'prod/signing-key' };
  const request = await submitRequest(archive, input({ requestId: 'rotate-key', requestType: 'key-rotation', change, risk: 'critical' }), { now: T0 });
  assert.equal(request.requestType, 'key-rotation');
  assert.equal((await evaluateGate(archive, change, { now: T0 })).allowed, false);
  await recordDecision(archive, { requestId: 'rotate-key', decision: 'approved', reviewer: 'octavia-sterling' }, { now: T0 });
  assert.equal((await evaluateGate(archive, change, { approvalRequestId: 'rotate-key', now: T0 })).allowed, true);
});

// End-to-end: the Orca needs-you / decision_gate caller ----------------------
test('the Orca channel is wired end to end: ask, read decision, record, gate', async () => {
  const archive = createMemoryArchive();
  const calls = [];
  let decisionLine = null;
  const run = async (command, args) => {
    calls.push([command, ...args]);
    if (args[0] === 'orchestration') return { stdout: decisionLine || '', exitCode: 0 };
    return { stdout: '{}', exitCode: 0 };
  };
  const channel = createOrcaChannel({ run });
  const change = { kind: 'production-migration', description: 'Migrate prod schema', target: 'prod/db' };
  await submitRequest(archive, input({ requestId: 'migrate-prod', requestType: 'destructive-change', change, risk: 'critical', reviewers: ['octavia-sterling'] }), { now: T0, channel });
  // the request reached the Orca needs-you channel
  assert.equal(calls[0][0], 'orca');
  assert.deepEqual(calls[0].slice(1, 4), ['item', 'needs-you', '--ask']);
  assert.ok(calls[0].join(' ').includes('migrate-prod') === false); // body is human evidence, not an internal id

  // the owner approves through decision_gate, then the API records it
  decisionLine = JSON.stringify({ requestId: 'migrate-prod', decision: 'approved', reviewer: 'octavia-sterling', note: 'go ahead' });
  const recorded = await approveViaChannel(archive, 'migrate-prod', { channel, now: T0 });
  assert.equal(recorded.recorded, true);
  assert.equal(recorded.request.status, 'approved');
  assert.equal((await evaluateGate(archive, change, { approvalRequestId: 'migrate-prod', now: T0 })).allowed, true);
});

test('approveViaChannel does nothing until the channel has a decision', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'waiting' }), { now: T0 });
  const result = await approveViaChannel(archive, 'waiting', { channel: { async readDecision() { return null; } }, now: T0 });
  assert.deepEqual(result, { recorded: false, reason: 'no-decision-yet', requestId: 'waiting' });
});

// Contract helpers -----------------------------------------------------------
test('listRequests filters by resolved status', async () => {
  const archive = createMemoryArchive();
  await submitRequest(archive, input({ requestId: 'first' }), { now: T0 });
  await submitRequest(archive, input({ requestId: 'second' }), { now: T0 });
  await recordDecision(archive, { requestId: 'first', decision: 'approved', reviewer: 'nate-houk' }, { now: T0 });
  assert.deepEqual((await listRequests(archive, { status: 'pending', now: T0 })).map((request) => request.requestId), ['second']);
  assert.deepEqual((await listRequests(archive, { status: 'approved', now: T0 })).map((request) => request.requestId), ['first']);
});

test('the Orca channel needs a run function', () => {
  assert.throws(() => createOrcaChannel({}), /run\(command, args\)/);
});
