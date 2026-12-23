import type {
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { aiVaultScanIssueText } from '../../../../shared/ai-vault/scanning/ai-vault-scan-issue-copy'
import { errorMessage } from '../../../../shared/errors/error-message'
import { locateForeignSqliteReaderEntry } from '../../../foreign-sqlite-readers/foreign-sqlite-reader-entry-path'
import {
  recordLongJournalReadSnapshot,
  type JournalReadSnapshotOwner
} from '../../../native-chat/agent-session-journal/journal-read-snapshot-span'
import { WorkerThreadRequestQueue } from '../../../worker-threads/worker-thread-request-queue'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import type { WorkerThreadFactory } from '../../../worker-threads/worker-thread-transport'
import { asRecord } from '../../parsing/session-record-fields'
import { parseOpenCodeSqliteCaptureValue } from '../opencode/reader-transport/session-scanner-opencode-sqlite-worker-response'
import type {
  EpsilonKitJournalCaptureResume,
  EpsilonKitJournalCaptureValue,
  EpsilonKitJournalDiscoveryRow,
  EpsilonKitJournalSqliteRequest,
  EpsilonKitJournalSqliteResponse
} from './epsilonkit-journal-sqlite-protocol'

const DISCOVER_TIMEOUT_MS = 30_000
const PARSE_TIMEOUT_MS = 15_000
const CAPTURE_TIMEOUT_MS = 30_000
const IDLE_TEARDOWN_MS = 30_000
const MAX_CONSECUTIVE_DEATHS = 3

class EpsilonKitJournalWorkerUnavailableError extends Error {}

export class EpsilonKitJournalSqliteWorkerClient {
  private readonly requests: WorkerThreadRequestQueue<
    EpsilonKitJournalSqliteRequest,
    EpsilonKitJournalSqliteResponse
  >

  constructor(options: {
    workerFactory: WorkerThreadFactory
    log?: (message: string) => void
    idleTeardownMs?: number
  }) {
    const log = options.log ?? ((message: string) => console.warn(message))
    this.requests = new WorkerThreadRequestQueue({
      factory: options.workerFactory,
      idleTeardownMs: options.idleTeardownMs ?? IDLE_TEARDOWN_MS,
      queueCap: {
        maxQueuedCalls: 64,
        describeFull: () => 'EpsilonKit journal SQLite reader queue is full.'
      },
      maxConsecutiveDeaths: MAX_CONSECUTIVE_DEATHS,
      createUnavailableError: (message) => new EpsilonKitJournalWorkerUnavailableError(message),
      describeTimeout: (ms) => `EpsilonKit journal SQLite worker timed out after ${ms}ms`,
      describeExit: (code) => `EpsilonKit journal SQLite worker exited with code ${code}`,
      describeCrashLoop: (lastError) =>
        `EpsilonKit journal SQLite worker crashed repeatedly; skipping remaining sessions (${lastError})`,
      onUnavailable: (err) =>
        log(
          `EpsilonKit journal SQLite worker unavailable; skipping journal history. ${errorMessage(err)}`
        )
    })
  }

  async discover(args: {
    dbPath: string
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    issues: AiVaultScanIssue[]
    signal?: AbortSignal
  }): Promise<EpsilonKitJournalDiscoveryRow[]> {
    try {
      const response = await this.dispatch(
        (id) => ({
          id,
          kind: 'epsilonkitJournalDiscover',
          dbPath: args.dbPath,
          ...(args.folderWorkspacePathsById
            ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
            : {})
        }),
        DISCOVER_TIMEOUT_MS,
        args.signal
      )
      if (response.kind !== 'epsilonkitJournalDiscover') {
        throw new Error('Unexpected EpsilonKit journal discover response.')
      }
      args.issues.push(...response.value.issues)
      return response.value.rows
    } catch (err) {
      if (args.signal?.aborted) {
        throw err
      }
      args.issues.push({
        agent: 'devin',
        kind: 'scope',
        path: args.dbPath,
        ...(err instanceof EpsilonKitJournalWorkerUnavailableError
          ? aiVaultScanIssueText('epsilonkitJournalScannerUnavailable')
          : aiVaultScanIssueText('epsilonkitJournalScanIncomplete', { detail: errorMessage(err) }))
      })
      return []
    }
  }

  async parse(args: {
    dbPath: string
    epsilonkitSessionId: string
    platform: NodeJS.Platform
    fullFirstUserPrompt?: boolean
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    signal?: AbortSignal
  }): Promise<AiVaultSession | null> {
    const response = await this.dispatch(
      (id) => ({
        id,
        kind: 'epsilonkitJournalParse',
        dbPath: args.dbPath,
        epsilonkitSessionId: args.epsilonkitSessionId,
        platform: args.platform,
        ...(args.fullFirstUserPrompt ? { fullFirstUserPrompt: true } : {}),
        ...(args.folderWorkspacePathsById
          ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
          : {})
      }),
      PARSE_TIMEOUT_MS,
      args.signal
    )
    if (response.kind !== 'epsilonkitJournalParse') {
      throw new Error('Unexpected EpsilonKit journal parse response.')
    }
    return response.value
  }

  async capture(args: {
    dbPath: string
    epsilonkitSessionId: string
    platform: NodeJS.Platform
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    resume?: EpsilonKitJournalCaptureResume
    signal?: AbortSignal
  }): Promise<EpsilonKitJournalCaptureValue> {
    const response = await this.dispatch(
      (id) => ({
        id,
        kind: 'epsilonkitJournalCapture',
        dbPath: args.dbPath,
        epsilonkitSessionId: args.epsilonkitSessionId,
        platform: args.platform,
        ...(args.folderWorkspacePathsById
          ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
          : {}),
        ...(args.resume ? { resume: args.resume } : {})
      }),
      CAPTURE_TIMEOUT_MS,
      args.signal
    )
    if (response.kind !== 'epsilonkitJournalCapture') {
      throw new Error('Unexpected EpsilonKit journal capture response.')
    }
    return parseEpsilonKitJournalCaptureValue(response.value)
  }

  dispose(): void {
    this.requests.dispose()
  }

  private async dispatch(
    buildRequest: (id: number) => EpsilonKitJournalSqliteRequest,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<Extract<EpsilonKitJournalSqliteResponse, { ok: true }>> {
    let requestKind: EpsilonKitJournalSqliteRequest['kind'] = 'epsilonkitJournalDiscover'
    const response = await this.requests.dispatch(
      (id) => {
        const request = buildRequest(id)
        requestKind = request.kind
        return request
      },
      timeoutMs,
      signal
    )
    if (response.maxSnapshotMs !== undefined) {
      const owner: JournalReadSnapshotOwner =
        requestKind === 'epsilonkitJournalDiscover'
          ? 'ai-vault-discover'
          : requestKind === 'epsilonkitJournalParse'
            ? 'ai-vault-parse'
            : 'ai-vault-capture'
      recordLongJournalReadSnapshot(owner, response.maxSnapshotMs, requestKind)
    }
    if (!response.ok) {
      throw new Error(response.error)
    }
    return response
  }
}

let sharedClient: Promise<EpsilonKitJournalSqliteWorkerClient> | null = null
let reportedMissingBundle = false

export function getEpsilonKitJournalSqliteClient(): Promise<EpsilonKitJournalSqliteWorkerClient> {
  if (sharedClient) {
    return sharedClient
  }
  const pending = locateForeignSqliteReaderEntry(__dirname).then((workerPath) => {
    if (!workerPath && sharedClient === pending) {
      sharedClient = null
    }
    if (workerPath) {
      reportedMissingBundle = false
    }
    return new EpsilonKitJournalSqliteWorkerClient({
      ...(workerPath ? {} : { log: reportMissingBundleOnce }),
      workerFactory: () => {
        if (!workerPath) {
          throw new Error(`EpsilonKit journal SQLite worker entry not found under ${__dirname}`)
        }
        return spawnWorkerThread(workerPath, { name: 'epsilonkit-foreign-sqlite-reader' })
      }
    })
  })
  sharedClient = pending
  return pending
}

function reportMissingBundleOnce(message: string): void {
  if (!reportedMissingBundle) {
    reportedMissingBundle = true
    console.warn(message)
  }
}

export async function discoverEpsilonKitJournalRowsViaWorker(args: {
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  issues: AiVaultScanIssue[]
  signal?: AbortSignal
}): Promise<EpsilonKitJournalDiscoveryRow[]> {
  return (await getEpsilonKitJournalSqliteClient()).discover(args)
}

export async function parseEpsilonKitJournalSessionViaWorker(args: {
  dbPath: string
  epsilonkitSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  signal?: AbortSignal
}): Promise<AiVaultSession | null> {
  return (await getEpsilonKitJournalSqliteClient()).parse(args)
}

export async function captureEpsilonKitJournalSessionViaWorker(args: {
  dbPath: string
  epsilonkitSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  resume?: EpsilonKitJournalCaptureResume
  signal?: AbortSignal
}): Promise<EpsilonKitJournalCaptureValue> {
  return (await getEpsilonKitJournalSqliteClient()).capture(args)
}

function parseEpsilonKitJournalCaptureValue(value: unknown): EpsilonKitJournalCaptureValue {
  const { session, messages } = parseOpenCodeSqliteCaptureValue(value)
  const record = asRecord(value)
  return {
    session,
    messages,
    mode: record?.mode === 'append' ? 'append' : 'replace',
    committedSequence: typeof record?.committedSequence === 'number' ? record.committedSequence : 0,
    ...(typeof record?.prefixHash === 'string' && record.prefixHash.length > 0
      ? { prefixHash: record.prefixHash }
      : {})
  }
}
