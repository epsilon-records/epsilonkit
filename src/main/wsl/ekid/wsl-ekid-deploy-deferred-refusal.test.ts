// @epsilonkit-isolated-worker -- vi.mock stands in for the deploy's hold, recovery, install and update steps.
// #72806 QA: an update deferred over an incumbent the slot guard refused keeps that refusal, so the
// deferred connect's error carries it and liveness holds instead of relaunching.
import { expect, it, vi } from 'vitest'
import type { EkidHostTransport } from '../../managed-server/install/ekid-host-transport'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { EkidLaunchBlockedError } from '../../managed-server/activation/ekid-launch-blocked'
import { UNVERIFIABLE_EKID_TERMINAL_CENSUS } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { deployAndLaunchWslEkid } from './wsl-ekid-deploy'

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getVersion: () => '1.0.0', getPath: () => '/tmp' })
}))
vi.mock('./wsl-ekid-held-context', () => ({
  holdWslDistroWithContext: async () => ({
    context: { activationRecord: { active: '0.1.0+old' }, serverTarget: {} },
    connectState: null,
    launchIdentity: { holder: 'adopted', linuxUser: null, defaultLinuxUser: null }
  })
}))
vi.mock('../../managed-server/lifecycle/ekid-managed-runtime-context', async (original) => ({
  ...(await original<object>()),
  managedEkidSlot: () => ({})
}))
vi.mock('./wsl-ekid-connect-state-snapshot', () => ({
  wslEkidConnectStateHints: () => ({ instanceLock: () => undefined, deployPreRead: () => ({}) })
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
  readLocalFullVersion: () => '0.1.0+new'
}))
vi.mock('../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves', () => ({
  isWslMoveUnderwayOnHost: () => false
}))
vi.mock('./wsl-ekid-one-fence-deploy', () => ({
  deployWslEkidWithOneFence: async () => ({
    deployed: {
      outcome: 'installed-not-activated',
      code: 'ekid_update_terminal_census_unavailable',
      reason: 'deferred',
      fullVersion: '0.1.0+new'
    },
    woken: false
  })
}))
vi.mock('./wsl-ekid-failed-install-removal', () => ({
  removeFailedFreshWslEkidInstall: async () => {}
}))
vi.mock('./wsl-ekid-update-admission', () => ({
  admitWslEkidLaunch: async (args: { record: object }) => args.record,
  readRestoredWslEkidRecord: async () => null,
  recordWslEkidUpdateFailure: () => {},
  wslEkidDeferralFailure: () => null,
  wslEkidDeployPolicy: () => ({}),
  wslEkidDeferredUpdate: async () => ({
    candidateVersion: '0.1.0+new',
    code: 'ekid_update_terminal_census_unavailable',
    reason: 'deferred',
    forceable: true
  })
}))

it('carries the refused incumbent onto the deferred launch', async () => {
  const s2 = new EkidLaunchBlockedError('S2', false)
  const launch = await deployAndLaunchWslEkid('Ubuntu', {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked steps never use the holder or transport.
    holder: {} as WslDistroHolder,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    createTransport: () => ({}) as EkidHostTransport,
    readRegistryId: async () => null,
    readIncumbent: async () => ({
      census: UNVERIFIABLE_EKID_TERMINAL_CENSUS,
      readiness: null,
      recount: async () => UNVERIFIABLE_EKID_TERMINAL_CENSUS,
      releaseAdmission: async () => {},
      launchBlocked: s2
    })
  })
  expect(launch).toMatchObject({ outcome: 'deferred', launchBlocked: s2 })
})
