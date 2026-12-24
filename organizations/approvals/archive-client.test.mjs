import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARCHIVE_CHANNEL, ARCHIVE_SOURCE, createArchiveClient, fromArchiveEnvelope,
  matchesSourceRef, toArchiveEvent,
} from './archive-client.mjs';

const T0 = new Date('2026-12-24T00:00:00.000Z');
const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, options = {}) => {
    calls.push({ url, options });
    const body = handler(url, options) ?? {};
    return {
      ok: body.status ? body.status < 400 : true,
      status: body.status || 200,
      async text() { return JSON.stringify(body.body ?? body); },
    };
  };
  impl.calls = calls;
  return impl;
}

function envelopeFor(record, { sourceRef = record.requestId, kind = null, seq = 1 } = {}) {
  const event = toArchiveEvent(record, { position: seq });
  return {
    id: `rec_${seq}`,
    source_ref: sourceRef,
    kind: kind || event.kind,
    integrity: { seq, record_hash: 'a'.repeat(64), prev_hash: 'b'.repeat(64) },
    content: { blocks: event.blocks },
  };
}

const requestRecord = {
  kind: 'request',
  requestId: 'rotate-deploy-key',
  title: 'Rotate the deploy key',
  change: { kind: 'key-rotation', description: 'Rotate the deploy key', target: 'prod/deploy-key' },
  reviewers: ['octavia-sterling', 'nate-houk'],
  requestedBy: 'octavia-sterling',
  itemId: '897',
  at: '2026-12-24T00:00:00.000Z',
};
const decisionRecord = { kind: 'decision', requestId: 'rotate-deploy-key', decision: 'approved', reviewer: 'nate-houk', at: '2026-12-24T00:10:00.000Z' };

test('a gate record maps to the settled archive ingest event with requestId as source_ref', () => {
  const event = toArchiveEvent(requestRecord, { position: 7 });
  assert.equal(event.source, ARCHIVE_SOURCE);
  assert.equal(event.channel, ARCHIVE_CHANNEL);
  assert.equal(event.kind, 'approval_request');
  assert.equal(event.source_ref, 'rotate-deploy-key');
  assert.equal(event.class, 'standard', 'approvals are ordinary message records, not reasoning');
  assert.equal(event.occurred_at, '2026-12-24T00:00:00.000Z');
  assert.equal(event.position, 7);
  assert.equal(event.item_id, '897');
  assert.deepEqual(event.items, ['item:897']);
  assert.match(event.dedupe, /^[0-9a-f]{64}$/);
  assert.deepEqual(event.participants.from, { name: 'octavia-sterling', kind: 'agent' });
  assert.deepEqual(event.participants.to.map((party) => party.name), ['octavia-sterling', 'nate-houk']);
  assert.equal(event.blocks[0].type, 'subject');
  assert.equal(event.blocks[1].type, 'event');
  assert.deepEqual(fromArchiveEnvelope({ id: 'rec_x', content: { blocks: event.blocks } }), requestRecord);
});

test('matchesSourceRef binds an envelope to the exact request by source_ref', () => {
  assert.equal(matchesSourceRef({ source_ref: 'rotate-deploy-key' }, 'rotate-deploy-key'), true);
  assert.equal(matchesSourceRef({ source_ref: 'another-request' }, 'rotate-deploy-key'), false);
  assert.equal(matchesSourceRef({ source_ref: null }, 'rotate-deploy-key'), false);
});

test('append posts one event plus health to /ingest with the write-only ingest token', async () => {
  const integrity = { seq: 41, record_hash: 'c'.repeat(64), prev_hash: 'd'.repeat(64) };
  const fetchImpl = fakeFetch(() => ({ body: { accepted: 1, duplicates: 0, rejected: {}, integrity } }));
  const client = createArchiveClient({ writeToken: 'ingest-token', fetchImpl, positionFor: () => 11, now: () => T0 });
  const stored = await client.append(requestRecord);
  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, '/api/archive/v1/ingest');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers.authorization, 'Bearer ingest-token');
  const sent = JSON.parse(call.options.body);
  assert.equal(sent.events.length, 1);
  assert.equal(sent.events[0].source_ref, 'rotate-deploy-key');
  assert.equal(sent.events[0].kind, 'approval_request');
  assert.deepEqual(sent.health, { source: ARCHIVE_SOURCE, pending: 0 });
  assert.deepEqual(stored.archive.integrity, integrity);
  // head comes from our own ingest response, not /coverage
  assert.deepEqual(await client.head(), { seq: 41, head: 'c'.repeat(64), prevHash: 'd'.repeat(64) });
});

test('a rejected event raises rather than silently dropping the record', async () => {
  const fetchImpl = fakeFetch(() => ({ body: { accepted: 0, duplicates: 0, rejected: { 0: 'invalid event field: kind' } } }));
  const client = createArchiveClient({ writeToken: 't', fetchImpl });
  await assert.rejects(() => client.append(requestRecord), /archive rejected event/);
});

test('a duplicate event is accepted idempotently', async () => {
  const fetchImpl = fakeFetch(() => ({ body: { accepted: 0, duplicates: 1, rejected: {} } }));
  const client = createArchiveClient({ writeToken: 't', fetchImpl });
  const stored = await client.append(requestRecord);
  assert.equal(stored.archive.duplicates, 1);
});

test('the gate holds no read credential: read-back needs the console surface', async () => {
  const fetchImpl = fakeFetch(() => ({}));
  const client = createArchiveClient({ writeToken: 't', fetchImpl });
  await assert.rejects(() => client.list({ kind: 'decision' }), /audit console surface/);
  await assert.rejects(() => client.verifyIntegrity({ fromSeq: 1, toSeq: 2 }), /audit console surface/);
  // no read credential option is accepted or used
  assert.equal(client.readBackStatus().stub, true);
});

test('read-back uses the console surface with channel+kind over a bounded since window', async () => {
  const searches = [];
  const readSurface = {
    async search(params) {
      searches.push(params);
      return { items: [envelopeFor(decisionRecord, { seq: 9 })], integrity: { seq: 9, record_hash: 'e'.repeat(64) } };
    },
  };
  const fetchImpl = fakeFetch(() => ({}));
  const client = createArchiveClient({ writeToken: 'w', fetchImpl, readSurface, now: () => T0, sinceWindowMs: WINDOW_MS });
  const records = await client.list({ kind: 'decision', requestId: 'rotate-deploy-key' });
  assert.deepEqual(records, [decisionRecord]);
  // reads never hit the archive directly and never carry a bearer token
  assert.equal(fetchImpl.calls.length, 0);
  assert.equal(searches.length, 1);
  assert.equal(searches[0].channel, ARCHIVE_CHANNEL);
  assert.equal(searches[0].kind, 'approval_decision');
  assert.equal(searches[0].since, new Date(T0.getTime() - WINDOW_MS).toISOString());
  assert.equal(searches[0].limit, 200);
  // no free-text q: exact matching is client-side by source_ref
  assert.equal('q' in searches[0], false);
  // the result is explicitly not a complete scan
  assert.equal(records.readBack.complete, false);
  assert.equal(records.readBack.stub, true);
  assert.equal(records.readBack.exactSourceRefFilter, false);
  assert.equal(records.readBack.truncated, false);
  assert.match(records.readBack.note, /not a complete scan/);
  // head now comes from the search envelope integrity
  assert.deepEqual(await client.head(), { seq: 9, head: 'e'.repeat(64), prevHash: null });
});

test('source_ref matching is client-side over the bounded window', async () => {
  const readSurface = {
    async search() {
      return { items: [
        envelopeFor(requestRecord, { seq: 1 }),
        envelopeFor(requestRecord, { sourceRef: 'someone-elses-request', seq: 2 }),
        envelopeFor({ ...decisionRecord, requestId: 'rotate-deploy-key' }, { seq: 3, kind: 'approval_request' }),
      ] };
    },
  };
  const client = createArchiveClient({ writeToken: 'w', readSurface, now: () => T0 });
  const records = await client.list({ kind: 'request', requestId: 'rotate-deploy-key' });
  assert.equal(records.length, 1);
  assert.equal(records[0].requestId, 'rotate-deploy-key');
  assert.equal(records[0].kind, 'request');
});

test('a page cap marks the read-back truncated, never complete', async () => {
  const readSurface = { async search() { return { items: [], next_cursor: 'more' }; } };
  const client = createArchiveClient({ writeToken: 'w', readSurface, now: () => T0, maxPages: 3 });
  const records = await client.list({ kind: 'decision', requestId: 'rotate-deploy-key' });
  assert.equal(records.readBack.truncated, true);
  assert.equal(records.readBack.complete, false);
});

test('verifyIntegrity delegates to the console surface and is required for proof', async () => {
  const seen = [];
  const readSurface = {
    async search() { return { items: [] }; },
    async verify(params) { seen.push(params); return { ok: true }; },
  };
  const client = createArchiveClient({ writeToken: 'w', readSurface });
  assert.deepEqual(await client.verifyIntegrity({ fromSeq: 5, toSeq: 9 }), { ok: true });
  assert.deepEqual(seen, [{ from_seq: 5, to_seq: 9 }]);

  const noVerify = createArchiveClient({ writeToken: 'w', readSurface: { async search() { return { items: [] }; } } });
  await assert.rejects(() => noVerify.verifyIntegrity({ fromSeq: 1, toSeq: 2 }), /integrity\/verify/);
});

test('get returns the newest matching record and null when absent', async () => {
  const readSurface = { async search() { return { items: [envelopeFor(decisionRecord, { seq: 4 })] }; } };
  const client = createArchiveClient({ writeToken: 'w', readSurface });
  assert.deepEqual(await client.get('decision', 'rotate-deploy-key'), decisionRecord);
  assert.equal(await client.get('decision', 'missing-request'), null);
});
