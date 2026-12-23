import { getEpsilonKitUninstallStepStates } from '../../../../../../shared/uninstall/epsilonkit-uninstall-steps'
import {
  ORCA_UNINSTALL_STEPS,
  type EpsilonKitUninstallAgentEntry,
  type EpsilonKitUninstallEntryState,
  type EpsilonKitUninstallHostEntry,
  type EpsilonKitUninstallPlan,
  type EpsilonKitUninstallRunStepArgs
} from '../../../../../../shared/uninstall/epsilonkit-uninstall-types'

export function isEpsilonKitUninstallProblem(state: EpsilonKitUninstallEntryState): boolean {
  return state === 'error' || state === 'needs-user'
}

export function countEpsilonKitUninstallProblems(plan: EpsilonKitUninstallPlan): number {
  return ORCA_UNINSTALL_STEPS.flatMap((step) => getEpsilonKitUninstallStepStates(plan, step)).filter(
    isEpsilonKitUninstallProblem
  ).length
}

/** Kept for a reason that can still clear (an agent that failed), not because another EpsilonKit build uses it. */
export function countEpsilonKitUninstallPendingKept(plan: EpsilonKitUninstallPlan): number {
  if (plan.otherEpsilonKitBuildName) {
    return 0
  }
  return ORCA_UNINSTALL_STEPS.flatMap((step) => getEpsilonKitUninstallStepStates(plan, step)).filter(
    (state) => state === 'kept-shared'
  ).length
}

// An entry the step ran on but the returned plan no longer lists is gone from disk.
function mergeById<T extends { state: EpsilonKitUninstallEntryState }>(
  previous: T[],
  next: T[],
  idOf: (entry: T) => string,
  only: readonly string[] | undefined
): T[] {
  const nextById = new Map(next.map((entry) => [idOf(entry), entry]))
  return previous.map((entry) => {
    const id = idOf(entry)
    if (only && !only.includes(id)) {
      return entry
    }
    return nextById.get(id) ?? { ...entry, state: 'removed' }
  })
}

function mergeSimple<T extends { state: EpsilonKitUninstallEntryState }>(
  previous: T | null,
  next: T | null
): T | null {
  if (!previous) {
    return null
  }
  return next ?? { ...previous, state: 'removed' }
}

const agentId = (entry: EpsilonKitUninstallAgentEntry): string => entry.agent
const hostId = (entry: EpsilonKitUninstallHostEntry): string => entry.hostId

/** Takes only the entries the step ran on, so a backend rescan can't drop rows the user is reading. */
export function mergeEpsilonKitUninstallStepResult(
  previous: EpsilonKitUninstallPlan,
  next: EpsilonKitUninstallPlan,
  { step, only }: EpsilonKitUninstallRunStepArgs
): EpsilonKitUninstallPlan {
  switch (step) {
    case 'agent-hooks':
      return {
        ...previous,
        agents: mergeById(previous.agents, next.agents, agentId, only),
        hookScripts:
          previous.hookScripts?.state === 'removed' || next.hookScripts?.state === 'kept-shared'
            ? previous.hookScripts
            : mergeSimple(previous.hookScripts, next.hookScripts)
      }
    case 'cli-command':
      return { ...previous, cliCommand: mergeSimple(previous.cliCommand, next.cliCommand) }
    case 'background-service':
      return {
        ...previous,
        backgroundService: mergeSimple(previous.backgroundService, next.backgroundService)
      }
    case 'hook-scripts':
      return { ...previous, hookScripts: mergeSimple(previous.hookScripts, next.hookScripts) }
    case 'ssh-hosts':
      return { ...previous, hosts: mergeById(previous.hosts, next.hosts, hostId, only) }
    case 'terminal-daemon':
      return {
        ...previous,
        terminalDaemon: mergeSimple(previous.terminalDaemon, next.terminalDaemon)
      }
  }
}
