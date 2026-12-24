// Archive client for the shared approval gate: the one file that talks to the
// audit archive. Swapping it for the deployed client is a one-file change; the
// gate API (gate.mjs) and its tests never import this module.
//
// Contract basis (read from the item 749/796/797 threads and the merged
// epsilon-infrastructure audit_archive/openapi.json @ main):
//   - base path /api/archive/v1, JSON, UTC ISO-8601, opaque cursors;
//   - the write path is SETTLED: POST /ingest, role "ingest", a short-lived
//     (<= 5 min) collector bearer token bound to the request body, write-only,
//     body {events:[event], health:{...}}, response {accepted, duplicates,
//     rejected}. Records are appended with server seq + record_hash/prev_hash;
//     there is no update or delete endpoint. Dedupe is the caller's sha256.
//   - event shape: required source, source_ref, channel, kind, occurred_at;
//     dedupe (sha256 hex), class (standard|sensitive-reasoning), position (int),
//     envelope fields (item_id, task_id, run_id, session_id, bot, agent, ...),
//     participants, blocks (type subject|text|event|...), secret_warnings.
//   - production deployment is item 797 and is NOT done, so this client is
//     written but not enabled in production.
//
// STUB (read-back): the published OpenAPI has no source/source_ref filter and
// the ingest credential is write-only, so reading approval records back is not
// a settled contract. The read functions below assume the archive will let a
// reader (session role viewer/auditor) filter by channel=approval and kind
// approval_*, and will return the event block so the gate record can be
// rebuilt. Confirm the exact filter and the reader grant with item 749 before
// enabling; until then use the in-memory reference archive in gate.mjs.
import { canonicalJson, sha256 } from './gate.mjs';

export const ARCHIVE_SOURCE = 'epsilonkit-approval-gate';
export const ARCHIVE_CHANNEL = 'approval';
export const KIND_TO_EVENT = {
  request: 'approval_request',
  decision: 'approval_decision',
  reminder: 'approval_reminder',
  expiry: 'approval_expiry',
};
export const EVENT_TO_KIND = Object.fromEntries(Object.entries(KIND_TO_EVENT).map(([kind, event]) => [event, kind]));

/** Map one gate record to the archive ingest event (settled write contract). */
export function toArchiveEvent(record, { source = ARCHIVE_SOURCE, position = Date.now() } = {}) {
  const kind = KIND_TO_EVENT[record.kind];
  if (!kind) throw new Error(`no archive event kind for gate record ${record.kind}`);
  const occurredAt = record.at || record.createdAt || new Date().toISOString();
  const title = record.title || `${record.kind} ${record.requestId}`;
  const fromName = record.requestedBy || record.reviewer || 'system';
  const to = (record.reviewers || []).map((name) => ({ name, kind: 'human' }));
  return {
    source,
    source_ref: `${record.kind}:${record.requestId}:${occurredAt}`,
    channel: ARCHIVE_CHANNEL,
    kind,
    occurred_at: occurredAt,
    class: 'standard',
    dedupe: sha256(canonicalJson({ source, kind, requestId: record.requestId, occurredAt, decision: record.decision ?? null })),
    position,
    ...(record.itemId ? { item_id: String(record.itemId) } : {}),
    ...(record.taskId ? { task_id: String(record.taskId) } : {}),
    ...(record.runId ? { run_id: String(record.runId) } : {}),
    ...(record.sessionId ? { session_id: String(record.sessionId) } : {}),
    participants: { from: { name: fromName, kind: 'agent' }, to },
    ...(record.itemId ? { items: [`item:${record.itemId}`] } : {}),
    prs: [],
    blocks: [
      { type: 'subject', text: title },
      { type: 'event', text: canonicalJson(record) },
    ],
    secret_warnings: [],
  };
}

/** Rebuild a gate record from an archive envelope (read-back stub). */
export function fromArchiveEnvelope(envelope) {
  const blocks = envelope?.content?.blocks || envelope?.blocks || [];
  const event = blocks.find((block) => block.type === 'event');
  if (!event) throw new Error(`archive envelope ${envelope?.id} has no event block`);
  return JSON.parse(event.text);
}

function defaultFetch(...args) {
  if (typeof fetch !== 'function') throw new Error('no fetch available; pass fetchImpl');
  return fetch(...args);
}

/**
 * Archive port implementation for gate.mjs.
 *
 * append() is the settled write path. get()/list()/head() are the read-back
 * stub described above: they need a reader credential and the assumed filters.
 */
export function createArchiveClient({
  baseUrl = '/api/archive/v1',
  writeToken,
  readToken,
  fetchImpl = defaultFetch,
  source = ARCHIVE_SOURCE,
  positionFor = () => Date.now(),
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('createArchiveClient needs fetchImpl');
  const base = baseUrl.replace(/\/$/, '');

  async function request(path, { method = 'GET', token, body } = {}) {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let parsed = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = { raw: text }; }
    if (!response.ok) throw new Error(`archive ${method} ${path} failed: ${response.status} ${JSON.stringify(parsed)}`);
    return parsed;
  }

  return {
    async append(record) {
      if (!writeToken) throw new Error('archive writeToken (ingest service credential) is required to append');
      const event = toArchiveEvent(record, { source, position: positionFor(record) });
      const result = await request('/ingest', {
        method: 'POST',
        token: writeToken,
        body: { events: [event], health: { source, pending: 0 } },
      });
      if (result?.rejected && Object.keys(result.rejected).length > 0) {
        throw new Error(`archive rejected event ${event.source_ref}: ${JSON.stringify(result.rejected)}`);
      }
      return { ...record, archive: { dedupe: event.dedupe, accepted: result?.accepted ?? null, duplicates: result?.duplicates ?? null } };
    },

    // --- read-back stub: assumes channel/kind/q filters and a reader grant ---
    async list({ kind = null, requestId = null } = {}) {
      if (!readToken) throw new Error('archive readToken (reader grant) is required to read approval records back');
      const params = new URLSearchParams({ channel: ARCHIVE_CHANNEL, limit: '200' });
      if (kind) params.set('kind', KIND_TO_EVENT[kind] || kind);
      if (requestId) params.set('q', requestId);
      const page = await request(`/messages/search?${params.toString()}`, { token: readToken });
      const items = page?.items || page?.results || page?.messages || [];
      return items.map(fromArchiveEnvelope).filter((record) => (kind ? record.kind === kind : true) && (requestId ? record.requestId === requestId : true));
    },

    async get(kind, id) {
      const records = await this.list({ kind, requestId: id });
      return records.at(-1) ?? null;
    },

    async head() {
      if (!readToken) throw new Error('archive readToken (reader grant) is required to read the archive head');
      const coverage = await request('/coverage', { token: readToken });
      const seq = coverage?.records?.seq ?? coverage?.seq ?? 0;
      const head = coverage?.records?.head ?? coverage?.head ?? null;
      return { seq, head };
    },
  };
}
