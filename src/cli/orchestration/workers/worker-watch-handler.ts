import type { CommandHandler } from '../../dispatch/dispatch'
import type { RuntimeClient } from '../../runtime/client'
import { RuntimeClientError } from '../../runtime/connection/types'
import type { RuntimeRpcSuccess } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { getPresentNonBlankStringFlag } from '../../arguments/flags'
import { printResult } from '../../output/command-result-output'
import { readInjectedAgentSessionId } from '../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../shared/agent-session/identity/orca-session-address-prefix'
import type { WorkerDockSnapshot } from '../../../shared/orchestration/dock/worker-dock'
import {
  watchedWorkers,
  workerWatchFrame,
  type WatchedDock,
  type WorkerWatchResult
} from './worker-watch-view'

const READ_MS = 2_000
const MAX_READ_MS = 30_000
const TICK_MS = 1_000
/** Workers can start workers; deeper trees than this are cut rather than polled without end. */
const MAX_DEPTH = 4

function watchedParty(flags: Map<string, string | boolean>): string {
  const session = getPresentNonBlankStringFlag(flags, 'session') ?? readInjectedAgentSessionId()
  if (!session) {
    throw new RuntimeClientError(
      'invalid_argument',
      'No chat to watch: run this inside an Orca chat, or pass --session <orca_session_id>.'
    )
  }
  return session.startsWith(ORCA_SESSION_ADDRESS_PREFIX)
    ? session
    : `${ORCA_SESSION_ADDRESS_PREFIX}${session}`
}

async function readDock(
  client: RuntimeClient,
  party: string,
  seen: ReadonlySet<string> = new Set()
): Promise<{ dock: WatchedDock; response: RuntimeRpcSuccess<WorkerDockSnapshot> }> {
  const response = await client.call<WorkerDockSnapshot>('orchestration.workerDockRead', {
    party,
    currentOnly: true
  })
  const path = new Set([...seen, party])
  const helpers = new Map<string, WatchedDock>()
  // One at a time: a poll must not open a burst of connections to a busy host.
  for (const row of path.size < MAX_DEPTH ? response.result.rows : []) {
    const child = row.sessionId ? `${ORCA_SESSION_ADDRESS_PREFIX}${row.sessionId}` : null
    if (child && !path.has(child)) {
      helpers.set(row.id, (await readDock(client, child, path)).dock)
    }
  }
  return { dock: { rows: response.result.rows, helpers }, response }
}

export const watchWorkers: CommandHandler = async ({ flags, client, json }) => {
  const party = watchedParty(flags)
  const first = await readDock(client, party)
  let dock = first.dock
  if (json || flags.has('once') || !process.stdout.isTTY) {
    const at = Date.now()
    const result: WorkerWatchResult = { session: party, at, workers: watchedWorkers(dock, at) }
    printResult({ ...first.response, result }, json, (value) =>
      workerWatchFrame(value, process.stdout.columns ?? 120)
    )
    return
  }
  let lost = ''
  let readMs = READ_MS
  let drawn = 0
  const draw = () => {
    const at = Date.now()
    const columns = process.stdout.columns ?? 80
    const frame = workerWatchFrame(
      { session: party, at, workers: watchedWorkers(dock, at) },
      columns
    )
    // Only what fits is drawn, so moving the cursor up always reaches the frame's first line.
    const lines = [...(lost ? [lost.slice(0, columns - 1)] : []), ...frame.split('\n')].slice(
      0,
      Math.max(1, (process.stdout.rows ?? 24) - 1)
    )
    // Wrapping is off while drawing: a wide character would push a line onto a second row.
    process.stdout.write(
      `${drawn ? `\x1b[${drawn}A` : ''}\r\x1b[J\x1b[?7l${lines.join('\n')}\x1b[?7h\n`
    )
    drawn = lines.length
  }
  // Ctrl+C ends the process at once, even mid-read: there is nothing to restore.
  setInterval(draw, TICK_MS)
  draw()
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, readMs))
    try {
      dock = (await readDock(client, party)).dock
      lost = ''
      readMs = READ_MS
    } catch (error) {
      readMs = Math.min(readMs * 2, MAX_READ_MS)
      // Keep the last frame, and say it is old rather than let it look live.
      lost = `Can't reach Orca; showing the last known state. ${error instanceof Error ? error.message : ''}`
    }
  }
}
