// @epsilonkit-isolated-worker -- vi.mock stands in for every deploy step before the ready answer.
// A WSL connect that ends ready launched nothing of its own (an admission served the running
// server), yet it proves the host serves: an earlier run of launch refusals there is over.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  endEkidLaunchBlockStreak,
  ekidLaunchBlockStreakKey,
  retryEkidLaunchBlock,
  setEkidLaunchBlockClockForTests
} from '../../managed-server/activation/ekid-launch-blocked'
import type { EkidHostTransport } from '../../managed-server/install/ekid-host-transport'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { deployAndLaunchWslEkid } from './wsl-ekid-deploy'

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({
    getVersion: () => '1.0.0',
    getPath: () => '/tmp/epsilonkit-user-data'
  })
}))
vi.mock('./wsl-ekid-held-context', () => ({
  holdWslDistroWithContext: async () => ({
    context: { activationRecord: { active: '0.1.0+aa01' }, serverTarget: {} },
    connectState: null,
    launchIdentity: { holder: 'adopted', linuxUser: null, defaultLinuxUser: null }
  })
}))
vi.mock('../../managed-server/lifecycle/ekid-managed-runtime-context', async (original) => ({
  ...(await original<object>()),
  managedEkidSlot: () => ({})
}))
vi.mock('./wsl-ekid-connect-state-snapshot', () => ({
  wslEkidConnectStateHints: () => ({ instanceLock: () => undefined })
}))
vi.mock('../../managed-server/activation/ekid-activation-recovery', () => ({
  recoverInterruptedEkidActivation: async () => ({ outcome: 'none' })
}))
vi.mock('./wsl-ekid-instance-adoption', () => ({
  adoptUnrecordedWslEkid: async () => ({ outcome: 'none' })
}))
vi.mock('./wsl-ekid-install-refusal', () => ({ refuseUninstalled: async () => {} }))
vi.mock('../../ekid/artifact-slots/ekid-artifact-materializer', () => ({
  materializeEkidArtifact: async () => '/tmp/ekid'
}))
vi.mock('../../managed-server/install/remote-versioned-install', async (original) => ({
  ...(await original<object>()),
  readLocalFullVersion: () => '0.1.0+aa01'
}))
vi.mock('../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves', () => ({
  isWslMoveUnderwayOnHost: () => false
}))
vi.mock('./wsl-ekid-active-probe', async (original) => ({
  ...(await original<object>()),
  readWslEkidPid: async () => 42
}))
// The admission serves the running server through the deploy's own ready answer.
vi.mock('./wsl-ekid-update-admission', async (original) => ({
  ...(await original<object>()),
  admitWslEkidLaunch: async (
    _admission: unknown,
    _name: string,
    readyLaunch: (serving: { fullVersion: string; readiness: object }) => Promise<object>
  ) => readyLaunch({ fullVersion: '0.1.0+aa01', readiness: {} })
}))

const transport = {
  getTarget: () => ({ kind: 'wsl', id: 'wsl:Ubuntu', distro: 'Ubuntu', label: 'Ubuntu' })
}
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked steps only name the target.
const conn = transport as unknown as EkidHostTransport
const key = ekidLaunchBlockStreakKey(conn, '/home/u/.orca-remote/.ekid-activation-transaction')
let clockMs = 0

beforeEach(() => {
  clockMs = 0
  setEkidLaunchBlockClockForTests(() => clockMs)
})

afterEach(() => {
  setEkidLaunchBlockClockForTests(null)
  endEkidLaunchBlockStreak(key)
})

describe('a WSL connect that ends ready', () => {
  it('ends the host’s run of launch refusals', async () => {
    expect(retryEkidLaunchBlock(key, 'M1')).toBe(true)
    clockMs += 40_000
    expect(retryEkidLaunchBlock(key, 'M1')).toBe(true)
    const launch = await deployAndLaunchWslEkid('Ubuntu', {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: an adopted holder is never released.
      holder: {} as WslDistroHolder,
      createTransport: () => conn,
      readRegistryId: async () => null
    })
    expect(launch).toMatchObject({ outcome: 'ready', pid: 42 })
    // Without the reset this third refusal, 40 s after the first, would surface.
    expect(retryEkidLaunchBlock(key, 'M1')).toBe(true)
  })
})
