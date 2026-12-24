// Archive client for the shared approval gate: the one file that talks to the
// audit archive. Swapping it for the deployed client is a one-file change; the
// gate API (gate.mjs) and its tests never import this module.
//
// Contract basis (item 749/796/797 threads and the merged
// epsilon-infrastructure audit_archive/openapi.json @ main):
//   - base path /api/archive/v1, JSON, UTC ISO-8601, opaque cursors;
//   - the write path is SETTLED: POST /ingest, role "ingest", a short-lived
//     (<= 5 min) collector bearer token bound to the request body, write-only,
//     body {events:[event], health:{...}}, response {accepted, duplicates,
//     rejected} plus integrity. Records are appended with server seq +
//     record_hash/prev_hash; there is no update or delete endpoint. Dedupe is
//     the caller's sha256.
//   - event shape: required source, source_ref, channel, kind, occurred_at;
//     dedupe (sha256 hex), class (standard|sensitive-reasoning), position (int),
//     envelope fields (item_id, task_id, run_id, session_id, bot, agent, ...),
//     participants, blocks (type subject|text|event|...), secret_warnings.
//   - approvals are ordinary message records (class "standard"), never
//     sensitive-reasoning, so the decision is readable without an
//     owner/auditor step-up.
//
// READ-BACK (still a stub until item 797 enables the console):
//   - the gate holds NO archive read token and NO viewer/auditor grant. Ingest
//     stays write-only. Reads go through the EpsilonKit audit console surface
//     (or the approved server-side proxy), which holds the scoped viewer
//     session server-side. `readSurface` below is that surface; the gate only
//     calls it.
//   - there is no dedicated approval read endpoint and no source_ref filter in
//     the published OpenAPI yet. Infrastructure is documenting an additive
//     source_ref filter before the console freeze. Until it exists this client
//     searches GET /messages/search with channel=approval and
//     kind=approval_<action> over a BOUNDED `since` window, then matches
//     source_ref CLIENT-SIDE. It is NOT a complete scan: a record older than
//     the window, or past the page cap, is not found, and the returned array
//     carries readBack.complete = false to say so. q is for human search and is
//     never used as an exact-key contract.
//   - head comes from integrity.seq in our own ingest response and the
//     search/envelope integrity {seq, record_hash, prev_hash}. It does not use
//     /coverage (capture coverage and health). GET /integrity/verify proves a
//     window when proof is needed.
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
// The read-back stub scans at most this far back, and at most this many pages.
export const DEFAULT_SOURCE_REF_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_MAX_PAGES = 20;
export const PAGE_LIMIT = 200;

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
    // Our requestId is the record's source_ref; the kind carries the action.
    source_ref: record.requestId,
    channel: ARCHIVE_CHANNEL,
    kind,
    occurred_at: occurredAt,
    // Ordinary message record: readable without owner/auditor step-up.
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

/** Rebuild a gate record from an archive envelope. */
export function fromArchiveEnvelope(envelope) {
  const blocks = envelope?.content?.blocks || envelope?.blocks || [];
  const event = blocks.find((block) => block.type === 'event');
  if (!event) throw new Error(`archive envelope ${envelope?.id} has no event block`);
  return JSON.parse(event.text);
}

/** True when this envelope is the exact record we asked for, by source_ref. */
export function matchesSourceRef(envelope, requestId) {
  return envelope?.source_ref === requestId;
}

function defaultFetch(...args) {
  if (typeof fetch !== 'function') throw new Error('no fetch available; pass fetchImpl');
  return fetch(...args);
}

function normaliseReadSurface(readSurface) {
  if (!readSurface) return null;
  if (typeof readSurface === 'function') return { search: readSurface };
  if (typeof readSurface.search === 'function') return readSurface;
  throw new Error('readSurface must be a search function or an object with search()');
}

/**
 * Archive port implementation for gate.mjs.
 *
 * append() is the settled write path (ingest credential, write-only).
 * get()/list()/head()/verifyIntegrity() go through the console read surface;
 * the gate itself holds no archive read credential.
 */
export function createArchiveClient({
  baseUrl = '/api/archive/v1',
  writeToken,
  fetchImpl = defaultFetch,
  source = ARCHIVE_SOURCE,
  positionFor = () => Date.now(),
  readSurface = null,
  sinceWindowMs = DEFAULT_SOURCE_REF_WINDOW_MS,
  maxPages = DEFAULT_MAX_PAGES,
  now = () => new Date(),
} = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('createArchiveClient needs fetchImpl');
  const base = baseUrl.replace(/\/$/, '');
  const reader = normaliseReadSurface(readSurface);
  // Last integrity seen from our own ingest response or a search envelope.
  let lastIntegrity = { seq: 0, recordHash: null, prevHash: null };

  function rememberIntegrity(integrity) {
    if (!integrity || typeof integrity.seq !== 'number') return;
    lastIntegrity = {
      seq: integrity.seq,
      recordHash: integrity.record_hash ?? integrity.recordHash ?? lastIntegrity.recordHash,
      prevHash: integrity.prev_hash ?? integrity.prevHash ?? lastIntegrity.prevHash,
    };
  }

  function requireReader() {
    if (!reader) {
      throw new Error('approval read-back goes through the EpsilonKit audit console surface; the gate holds no archive read credential. Pass readSurface.');
    }
    return reader;
  }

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

  function readBackMeta({ requestId, kind, since, truncated }) {
    return {
      stub: true,
      complete: false,
      truncated,
      exactSourceRefFilter: false,
      matchedBy: 'client-side source_ref over channel+kind in a bounded since window',
      since,
      windowMs: sinceWindowMs,
      requestId: requestId ?? null,
      kind: kind ? KIND_TO_EVENT[kind] || kind : 'approval_*',
      note: 'not a complete scan; a record older than the window or past the page cap is not returned',
    };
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
      // Head from our own ingest response, not /coverage.
      rememberIntegrity(result?.integrity);
      return {
        ...record,
        archive: {
          dedupe: event.dedupe,
          accepted: result?.accepted ?? null,
          duplicates: result?.duplicates ?? null,
          integrity: result?.integrity ?? null,
        },
      };
    },

    /**
     * Read approval records back through the console surface. Bounded `since`
     * window plus client-side source_ref matching; see the file header. The
     * returned array carries a non-enumerable `readBack` object stating that it
     * is not a complete scan.
     */
    async list({ kind = null, requestId = null } = {}) {
      const surface = requireReader();
      const since = new Date(new Date(now()).getTime() - sinceWindowMs).toISOString();
      const records = [];
      let cursor = null;
      let pages = 0;
      let truncated = false;
      do {
        const params = { channel: ARCHIVE_CHANNEL, since, limit: PAGE_LIMIT };
        if (kind) params.kind = KIND_TO_EVENT[kind] || kind;
        if (cursor) params.cursor = cursor;
        const page = await surface.search(params);
        rememberIntegrity(page?.integrity);
        const items = page?.items || page?.results || page?.messages || [];
        for (const envelope of items) {
          const record = fromArchiveEnvelope(envelope);
          if (kind && record.kind !== kind) continue;
          if (requestId && !matchesSourceRef(envelope, requestId)) continue;
          records.push(record);
        }
        cursor = page?.next_cursor ?? page?.nextCursor ?? null;
        pages += 1;
        if (cursor && pages >= maxPages) { truncated = true; break; }
      } while (cursor);
      Object.defineProperty(records, 'readBack', {
        value: readBackMeta({ requestId, kind, since, truncated }),
        enumerable: false,
      });
      return records;
    },

    async get(kind, id) {
      const records = await this.list({ kind, requestId: id });
      return records.at(-1) ?? null;
    },

    /** Head from the last integrity we saw; never /coverage. */
    async head() {
      return { seq: lastIntegrity.seq, head: lastIntegrity.recordHash, prevHash: lastIntegrity.prevHash };
    },

    /** Prove an integrity window through the console surface when proof is needed. */
    async verifyIntegrity({ fromSeq, toSeq } = {}) {
      const surface = requireReader();
      if (typeof surface.verify !== 'function') {
        throw new Error('readSurface has no verify(); GET /integrity/verify is the proof path and must be reached through the console surface');
      }
      return surface.verify({ from_seq: fromSeq, to_seq: toSeq });
    },

    /** Explicit statement of what is still stubbed. */
    readBackStatus() {
      return readBackMeta({ requestId: null, kind: null, since: null, truncated: false });
    },
  };
}
