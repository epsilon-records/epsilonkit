import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_CHANNEL, ARCHIVE_SOURCE, createArchiveClient, fromArchiveEnvelope, toArchiveEvent } from './archive-client.mjs';

function fakeFetch(handler) {
  const calls = [];
  const impl = async (url, options = {}) => {
    calls.push({ url, options });
    const result = handler(url, options);
    const body = result === undefined ? {} : result;
    return {
      ok: body.status ? body.status < 400 : true,
      status: body.status || 200,
      async text() { return JSON.stringify(body.body ?? body); },
    };
  };
  impl.calls = calls;
  return impl;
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

test('a gate record maps to the settled archive ingest event shape', () => {
  const event = toArchiveEvent(requestRecord, { position: 7 });
  assert.equal(event.source, ARCHIVE_SOURCE);
  assert.equal(event.channel, ARCHIVE_CHANNEL);
  assert.equal(event.kind, 'approval_request');
  assert.equal(event.occurred_at, '2026-12-24T00:00:00.000Z');
  assert.equal(event.class, 'standard');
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

test('append posts one event plus health to /ingest with the ingest token', async () => {
  const fetchImpl = fakeFetch(() => ({ body: { accepted: 1, duplicates: 0, rejected: {} } }));
  const client = createArchiveClient({ writeToken: 'ingest-token', fetchImpl, positionFor: () => 11 });
  const stored = await client.append(requestRecord);
  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, '/api/archive/v1/ingest');
  assert.equal(call.options.method, 'POST');
  assert.equal(call.options.headers.authorization, 'Bearer ingest-token');
  const sent = JSON.parse(call.options.body);
  assert.equal(sent.events.length, 1);
  assert.equal(sent.events[0].kind, 'approval_request');
  assert.equal(sent.events[0].position, 11);
  assert.deepEqual(sent.health, { source: ARCHIVE_SOURCE, pending: 0 });
  assert.equal(stored.archive.accepted, 1);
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

test('read-back is a documented stub that uses channel+kind+q and a reader grant', async () => {
  const decision = { kind: 'decision', requestId: 'rotate-deploy-key', decision: 'approved', reviewer: 'nate-houk', at: '2026-12-24T00:10:00.000Z' };
  const envelope = { id: 'rec_1', content: { blocks: [{ type: 'event', text: JSON.stringify(decision) }] } };
  const fetchImpl = fakeFetch(() => ({ body: { items: [envelope] } }));
  const client = createArchiveClient({ writeToken: 'w', readToken: 'reader-token', fetchImpl });
  const records = await client.list({ kind: 'decision', requestId: 'rotate-deploy-key' });
  assert.deepEqual(records, [decision]);
  const call = fetchImpl.calls[0];
  assert.match(call.url, /^\/api\/archive\/v1\/messages\/search\?/);
  assert.match(call.url, /channel=approval/);
  assert.match(call.url, /kind=approval_decision/);
  assert.match(call.url, /q=rotate-deploy-key/);
  assert.equal(call.options.headers.authorization, 'Bearer reader-token');
});

test('append needs the ingest credential and read-back needs a reader grant', async () => {
  const client = createArchiveClient({ fetchImpl: fakeFetch(() => ({})) });
  await assert.rejects(() => client.append(requestRecord), /writeToken/);
  await assert.rejects(() => client.list({ kind: 'decision' }), /readToken/);
});
