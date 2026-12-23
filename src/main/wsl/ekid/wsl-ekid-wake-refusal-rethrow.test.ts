// @epsilonkit-isolated-worker -- vi.mock stands in for the wake, which met an interrupted activation.
// A wake whose recovery relaunch the slot guard refused for good rethrows that typed refusal, so
// the reconnect ladder stops on it instead of retrying a plain error.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EkidLaunchBlockedError } from '../../managed-server/activation/ekid-launch-blocked'
import type { EkidSlotOptions } from '../../managed-server/activation/ekid-recovery-slot'
import { wakeAlreadyActiveEkid } from '../../managed-server/lifecycle/ekid-already-active-wake'
import { retryableConnectFailure } from '../host-lifecycle/wsl-host-connect-failure'
import { deployWslEkidWithOneFence } from './wsl-ekid-one-fence-deploy'

const wake = vi.hoisted((): { result: object } => ({ result: {} }))
vi.mock('../../managed-server/lifecycle/ekid-managed-wake', () => ({
  wakeStoppedManagedEkid: async () => wake.result,
  wakeExpectedEkidUnderOneFence: async () => wake.result
}))

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked wake never reads the slot.
const slot = {} as EkidSlotOptions
const lasting = new EkidLaunchBlockedError('S2', false, { context: 'recovery' })

function refused(launchBlocked?: EkidLaunchBlockedError): object {
  return { outcome: 'recovery-refused', reason: lasting.message, launchBlocked }
}

type OneFenceInputs = Parameters<typeof deployWslEkidWithOneFence>
/** An already-active deploy under an open fence, so the one-fence wake runs. */
function oneFenceInputs(): [OneFenceInputs[1], OneFenceInputs[2]] {
  const already = { outcome: 'already-active', fullVersion: '0.1.0+aa01' }
  const record = { active: '0.1.0+aa01' }
  return [
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the one-fence path reads only outcome and fullVersion.
    async () => already as Awaited<ReturnType<OneFenceInputs[1]>>,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked wake never reads the record.
    { preRead: { record: record as never, fenceOpen: true } }
  ]
}

afterEach(() => {
  wake.result = {}
})

describe('a wake whose recovery the slot guard refused', () => {
  it('rethrows the typed refusal from an already-active wake', async () => {
    wake.result = refused(lasting)
    const error = await wakeAlreadyActiveEkid(slot).catch((caught: unknown) => caught)
    expect(error).toBe(lasting)
    expect(retryableConnectFailure('Ubuntu', error)).toBe(lasting)
  })

  it('rethrows the typed refusal from a same-version one-fence deploy', async () => {
    wake.result = refused(lasting)
    const [deploy, hinted] = oneFenceInputs()
    const error = await deployWslEkidWithOneFence(slot, deploy, hinted).catch(
      (caught: unknown) => caught
    )
    expect(error).toBe(lasting)
  })

  it('keeps any other recovery refusal a plain error with its reason', async () => {
    wake.result = refused()
    await expect(wakeAlreadyActiveEkid(slot)).rejects.toThrow(lasting.message)
    await expect(wakeAlreadyActiveEkid(slot)).rejects.not.toBeInstanceOf(EkidLaunchBlockedError)
  })
})
