/**
 * A same-version WSL connect takes one activation fence instead of two: the deploy confirms the
 * slot is installed and skips its own fence, then the wake's fence re-reads the record and starts
 * the slot if it stopped. A fence the snapshot saw held, another version active by then, or a busy
 * fence all run the full deploy and wake, as before.
 */
import { ekidRecoveryRefusalError } from '../../managed-server/activation/ekid-launch-blocked'
import type { EkidActivationRecord } from '../../managed-server/activation/ekid-activation-record'
import { wakeExpectedEkidUnderOneFence } from '../../managed-server/lifecycle/ekid-managed-wake'
import type {
  EkidDeployOptions,
  EkidDeployResult
} from '../../managed-server/install/ekid-remote-deploy'
import type { EkidSlotOptions } from '../../managed-server/activation/ekid-recovery-slot'

type DeployExtra = Pick<EkidDeployOptions, 'preRead' | 'sameVersionFencedByCaller'>

export async function deployWslEkidWithOneFence(
  slot: EkidSlotOptions,
  deploy: (extra: DeployExtra) => Promise<EkidDeployResult>,
  hinted: { preRead?: { record: EkidActivationRecord; fenceOpen: boolean } }
): Promise<{ deployed: EkidDeployResult; woken: boolean }> {
  if (!hinted.preRead?.fenceOpen) {
    return { deployed: await deploy(hinted), woken: false }
  }
  const first = await deploy({ ...hinted, sameVersionFencedByCaller: true })
  if (first.outcome !== 'already-active') {
    return { deployed: first, woken: false }
  }
  const wake = await wakeExpectedEkidUnderOneFence(slot, first.fullVersion)
  if (wake.outcome === 'replan' || wake.outcome === 'fenced') {
    // The host moved since the snapshot, so this deploy takes no hints.
    return { deployed: await deploy({}), woken: false }
  }
  if (wake.outcome === 'recovery-refused') {
    throw ekidRecoveryRefusalError(wake)
  }
  return { deployed: first, woken: true }
}
