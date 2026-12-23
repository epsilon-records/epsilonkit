// Consume slot stop files; retain validated instance-bound requests as evidence until exit is proven.
import { unlinkSync, watch, type FSWatcher } from 'node:fs'
import { access, constants } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  EKID_STOP_REQUEST_FILENAME,
  type EkidManagedStopContext,
  type EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import {
  ekidManagedStopRequestPath,
  validateEkidManagedStopRequest
} from './ekid-managed-stop-request'
import { claimEkidManagedStopDecision } from './ekid-managed-stop-decision'
import { cancelEkidManagedStop } from './ekid-managed-stop-cancellation'
import {
  holdEkidTerminalAdmissionUntilExit,
  ownsEkidStopAdmissionFence
} from './ekid-stop-terminal-admission'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { watchedDirectoryDeletionCheck } from '../../../../shared/file-watch/windows-deleted-directory-watch'
import { EKID_MANAGED_STOP_PREPARE_DEADLINE_MS } from './ekid-stop-deadlines'
import { runBoundedEkidStopPrepare } from './ekid-bounded-stop-prepare'

export type EkidStopRequestListener = { close(): void }

const DEFAULT_POLL_INTERVAL_MS = 1_000

function listenForRequest<T>(
  requestPath: string,
  consume: (path: string) => T | null,
  onRequest: (request: T) => void,
  pollIntervalMs: number
): EkidStopRequestListener {
  let closed = false
  let lastFailure: string | null = null
  const check = (): void => {
    if (closed) {
      return
    }
    let request: T | null
    try {
      request = consume(requestPath)
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) {
        const failure = error instanceof Error ? error.message : String(error)
        if (failure !== lastFailure) {
          lastFailure = failure
          console.error(`[ekid] refused stop request at ${requestPath}:`, error)
        }
      }
      return
    }
    if (request === null) {
      return
    }
    closed = true
    stop()
    onRequest(request)
  }
  const isDirectoryDeleted = watchedDirectoryDeletionCheck(dirname(requestPath))
  let watcher: FSWatcher | null = null
  try {
    watcher = watch(dirname(requestPath), (event, changed) => {
      if (isDirectoryDeleted(event, changed)) {
        // Closing ends libuv's re-arm loop; polling still delivers requests.
        watcher?.close()
        return
      }
      if (!changed || basename(String(changed)) === basename(requestPath)) {
        check()
      }
    })
    watcher.on('error', (error) => console.error('[ekid] stop-request watcher failed:', error))
    watcher.unref()
  } catch (error) {
    // Polling still delivers requests when filesystem watching fails.
    console.error('[ekid] stop-request watcher could not start:', error)
  }
  const poll = setInterval(check, pollIntervalMs)
  poll.unref()
  const stop = (): void => {
    watcher?.close()
    clearInterval(poll)
  }
  check()
  return {
    close: () => {
      closed = true
      stop()
    }
  }
}

export function installEkidStopRequestListeners(
  onRequest: (managedStop?: EkidManagedStopRequest) => void,
  options: {
    installRoot: string
    managedStop?: EkidManagedStopContext
    /** Optional bounded preparation before onRequest; callers may instead prepare inside shutdown. */
    beforeManagedStop?: (request: EkidManagedStopRequest, signal: AbortSignal) => Promise<void>
    prepareDeadlineMs?: number
    pollIntervalMs?: number
  }
): EkidStopRequestListener {
  const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  const prepareDeadlineMs = Math.max(
    0,
    options.prepareDeadlineMs ?? EKID_MANAGED_STOP_PREPARE_DEADLINE_MS
  )
  // Initial checks can close listeners synchronously before setup returns.
  let closed = false
  const listeners: EkidStopRequestListener[] = []
  const close = (): void => {
    closed = true
    for (const listener of listeners) {
      listener.close()
    }
  }
  void access(options.installRoot, constants.W_OK).then(
    () => {
      if (closed) {
        return
      }
      listeners.push(
        listenForRequest(
          join(options.installRoot, EKID_STOP_REQUEST_FILENAME),
          (path) => {
            try {
              unlinkSync(path)
              return true
            } catch (error) {
              if (hasErrorCode(error, 'EACCES') || hasErrorCode(error, 'EROFS')) {
                return null
              }
              throw error
            }
          },
          () => {
            close()
            onRequest()
          },
          pollIntervalMs
        )
      )
    },
    () => {
      // Read-only or inaccessible install root cannot receive slot stop files.
    }
  )
  const managedStop = options.managedStop
  if (managedStop) {
    const prepare = options.beforeManagedStop
    listeners.push(
      listenForRequest(
        ekidManagedStopRequestPath(managedStop.instance),
        (path) => {
          const request = validateEkidManagedStopRequest(managedStop, path)
          const decision = claimEkidManagedStopDecision(request, 'dispatched', () =>
            ownsEkidStopAdmissionFence(request)
          )
          if (decision !== 'dispatched') {
            cancelEkidManagedStop(request, decision)
            if (decision === 'canceled') {
              throw new Error('ekid_managed_stop_canceled')
            }
            return null
          }
          if (request.admissionDeadline !== undefined) {
            holdEkidTerminalAdmissionUntilExit()
          }
          return request
        },
        (request) => {
          close()
          if (!prepare) {
            onRequest(request)
            return
          }
          void runBoundedEkidStopPrepare(
            (signal) => prepare(request, signal),
            prepareDeadlineMs,
            `[ekid] managed stop preparation exceeded ${prepareDeadlineMs}ms — continuing shutdown`
          ).finally(() => onRequest(request))
        },
        pollIntervalMs
      )
    )
  }
  return { close }
}
