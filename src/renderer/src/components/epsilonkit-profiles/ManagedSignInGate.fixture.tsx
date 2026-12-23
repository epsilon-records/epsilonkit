import React from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { EpsilonKitProfileAuthStatus } from '../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { ManagedSignInGate } from './ManagedSignInGate'
import { ManagedSignInGateStatusError } from './ManagedSignInGateStatusError'

const BASE_MANAGED: EpsilonKitProfileAuthStatus = {
  activeProfileId: 'local-default',
  configured: true,
  state: 'local',
  persistence: 'none',
  managedGate: {
    managed: true,
    blocked: true,
    reason: 'sign-in-required',
    allowedOrgIds: ['org_acme'],
    ssoDomainHint: 'acme.com',
    offlineGraceHours: 72,
    source: 'macos-mdm'
  }
}

function GateFrame({ children }: { children?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="relative h-[460px] w-full bg-background">
      {children ?? <ManagedSignInGate contained />}
    </div>
  )
}

export const signInRequired = defineFixture({
  width: 720,
  store: { epsilonkitProfileAuthStatus: BASE_MANAGED, epsilonkitProfileSignInProgress: null },
  render: () => <GateFrame />
})

export const orgMismatch = defineFixture({
  width: 720,
  store: {
    epsilonkitProfileAuthStatus: {
      ...BASE_MANAGED,
      state: 'connected',
      persistence: 'encrypted',
      cloud: {
        cloudProfileId: 'prof_1',
        userId: 'usr_1',
        email: 'personal@gmail.com',
        linkedAt: 1
      },
      managedGate: {
        ...BASE_MANAGED.managedGate!,
        reason: 'org-mismatch'
      }
    },
    epsilonkitProfileSignInProgress: null
  },
  render: () => <GateFrame />
})

export const offlineGraceExpired = defineFixture({
  width: 720,
  store: {
    epsilonkitProfileAuthStatus: {
      ...BASE_MANAGED,
      state: 'connected',
      persistence: 'encrypted',
      cloud: {
        cloudProfileId: 'prof_1',
        userId: 'usr_1',
        email: 'alex@acme.com',
        activeOrgId: 'org_acme',
        linkedAt: 1
      },
      managedGate: {
        ...BASE_MANAGED.managedGate!,
        reason: 'offline-grace-expired'
      }
    },
    epsilonkitProfileSignInProgress: null
  },
  render: () => <GateFrame />
})

export const policyInvalid = defineFixture({
  width: 720,
  store: {
    epsilonkitProfileAuthStatus: {
      ...BASE_MANAGED,
      managedGate: {
        ...BASE_MANAGED.managedGate!,
        reason: 'policy-invalid',
        source: 'dev-override',
        error:
          "Could not read ORCA_MANAGED_POLICY_FILE: ENOENT: no such file or directory, open 'C:\\ProgramData\\AcmeCorporation\\DeviceManagement\\EpsilonKit\\ManagedPolicy.json'"
      }
    },
    epsilonkitProfileSignInProgress: null
  },
  render: () => <GateFrame />
})

const statusErrorMessage =
  "EPERM: operation not permitted, open '\\\\fileserver01\\RoamingProfiles\\alexandra.richardson\\AppData\\Roaming\\EpsilonKit\\epsilonkit-profile-index.json'"

export const statusErrorLongError = defineFixture({
  width: 720,
  render: () => (
    <GateFrame>
      <ManagedSignInGateStatusError
        contained
        error={statusErrorMessage}
        retrying={false}
        onRetry={() => {}}
      />
    </GateFrame>
  )
})
