import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { WorkerDockStep } from '../../../../shared/orchestration/dock/worker-dock'
import { workerDockStep } from '../../../../shared/orchestration/dock/worker-dock-progress'

/** Tool actions arrive several a second; a dock read for them runs at most this often. */
const STEP_WAKE_MS = 2_000

type StepStatus = Pick<AgentStatusIpcPayload, 'toolName' | 'toolInput'>

export function dockStepSignature(rows: readonly StepStatus[]): string {
  return JSON.stringify(rows.map((row) => [row.toolName, row.toolInput]))
}

type SeenStep = { step?: WorkerDockStep; stepKey?: string }

/** The latest action seen, dated from when it was first seen. A turn between tools reports none, so
 *  the last one stands. Compared before masking and cutting, which can make two actions look alike;
 *  the key stays on this host. */
export function latestDockStep(
  kept: SeenStep | undefined,
  status: StepStatus,
  now: number
): SeenStep {
  const stepKey = dockStepSignature([status])
  const step = workerDockStep(status.toolName, status.toolInput, now)
  return !step || kept?.stepKey === stepKey
    ? { step: kept?.step, stepKey: kept?.stepKey }
    : { step, stepKey }
}

/** Wakes a dock subscription for step changes, several of them together. */
export function watchDockSteps(
  seen: Map<string, string>,
  wake: () => void
): { changed: (pane: string, rows: readonly StepStatus[]) => void; close: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  return {
    changed: (pane, rows) => {
      const step = dockStepSignature(rows)
      if (seen.get(pane) === step) {
        return
      }
      seen.set(pane, step)
      if (timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined
          wake()
        }, STEP_WAKE_MS)
        timer.unref?.()
      }
    },
    close: () => clearTimeout(timer)
  }
}
