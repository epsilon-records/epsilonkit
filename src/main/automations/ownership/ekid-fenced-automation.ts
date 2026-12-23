import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { Automation } from '../../../shared/automations/automation-definition'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../persistence/loading-store/store'
import { isManagedEkidSshTarget } from '../../ssh/targets/ssh-target-runtime-ownership'
import { moveProjectToManagedHostFirst } from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'
import { listEkidMigrationCutoverChainForTarget } from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'

export const EKID_FENCED_AUTOMATION =
  "This automation now runs on its SSH host's EpsilonKit server."

/** While a move is in flight, or once it took this row, any desktop write would break or duplicate it. Rows Move anyway left behind stay listed, skipped by managedEkidHostOf. */
export function isEkidFencedAutomation(
  store: Pick<Store, 'getSshTarget'>,
  automation: Pick<Automation, 'id' | 'executionTargetType' | 'executionTargetId'>,
  userDataPath: () => string = () => getAppEnvironment().getPath('userData')
): boolean {
  if (
    automation.executionTargetType !== 'ssh' ||
    store.getSshTarget(automation.executionTargetId)?.ekidFence === undefined
  ) {
    return false
  }
  let chain
  try {
    chain = listEkidMigrationCutoverChainForTarget(userDataPath(), automation.executionTargetId)
  } catch {
    return true // An unreadable journal can't show the row stayed behind.
  }
  return (
    chain.length === 0 ||
    chain.some(
      (cutover) =>
        cutover.phase === 'source-fenced' ||
        cutover.phase === 'destination-staged' ||
        cutover.manifest.payload.dormantState?.automations?.some(({ id }) => id === automation.id)
    )
  )
}

/** A desktop row on a host its managed EpsilonKit server now serves: it can never run here (#27499). */
export function managedEkidHostOf(
  store: Pick<Store, 'getSshTarget' | 'automationOwnerPrecondition'>,
  automation: Pick<Automation, 'id' | 'executionTargetType' | 'executionTargetId'>
): SshTarget | null {
  // The owner selector also covers local rows pinned to an SSH workspace.
  const selector = store.automationOwnerPrecondition(automation.id)?.selector
  const targetId =
    selector?.kind === 'ssh'
      ? selector.targetId
      : automation.executionTargetType === 'ssh'
        ? automation.executionTargetId
        : null
  const target = targetId ? store.getSshTarget(targetId) : undefined
  return target && isManagedEkidSshTarget(target) ? target : null
}

type SshLandingRow = Pick<Automation, 'executionTargetType' | 'executionTargetId'>
type SshLandingPin = { targetId: string } | null | undefined

/** The SSH host a row runs on: its own target, or the one its workspace is pinned to. */
function landingSshTargetId(row: SshLandingRow, pin: SshLandingPin): string | undefined {
  return row.executionTargetType === 'ssh' ? row.executionTargetId : pin?.targetId
}

/** A desktop row may not newly land on a managed host: it could never run here. */
export function refuseManagedEkidHost(
  state: { sshTargets?: readonly SshTarget[] },
  row: SshLandingRow,
  pin: SshLandingPin,
  previousRow?: SshLandingRow,
  previousPin?: SshLandingPin
): void {
  const targetId = landingSshTargetId(row, pin)
  if (!targetId || (previousRow && landingSshTargetId(previousRow, previousPin) === targetId)) {
    return
  }
  const target = state.sshTargets?.find((entry) => entry.id === targetId)
  if (target && isManagedEkidSshTarget(target)) {
    throw new Error(moveProjectToManagedHostFirst(target.label))
  }
}
