import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ORCA_CLOUD_LARK_CONNECTOR_FLAG } from '../../shared/epsilonkit-profiles/epsilonkit-cloud-capabilities'
import { createDefaultLocalEpsilonKitProfile } from '../../shared/epsilonkit-profiles/epsilonkit-profiles'
import {
  initializeActiveTeamProfile,
  observeActiveTeamSession
} from '../epsilonkit-profiles/cloud-auth/active-team-capabilities'
import { larkConnectorOn, onLarkConnectorSwitched } from './lark-switch'

const identity = {
  userId: 'user_test_lark',
  cloudProfileId: 'cloud_test_lark',
  email: 'tester@example.test',
  linkedAt: 1
}
const profile = { ...createDefaultLocalEpsilonKitProfile(1), cloud: identity }

/** `null` signs out; `undefined` signs in without the flag. */
async function setFlag(flagValue: boolean | null | undefined): Promise<void> {
  const flags: Record<string, boolean> =
    typeof flagValue === 'boolean' ? { [ORCA_CLOUD_LARK_CONNECTOR_FLAG]: flagValue } : {}
  const session = {
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: 2,
    identity,
    capabilities: { flags, refreshedAt: 1 }
  }
  observeActiveTeamSession('/epsilonkit', profile.id, flagValue === null ? undefined : session)
  await Promise.resolve()
}

describe('lark-switch', () => {
  beforeEach(() => {
    initializeActiveTeamProfile('/epsilonkit', profile)
  })

  afterEach(async () => {
    await setFlag(null)
  })

  it('is on by default and off only while EpsilonKit Cloud sends the flag as false', async () => {
    const seen: boolean[] = []
    const unwatch = onLarkConnectorSwitched((on) => seen.push(on))
    try {
      await setFlag(null)
      expect(larkConnectorOn()).toBe(true)
      await setFlag(undefined)
      expect(larkConnectorOn()).toBe(true)
      await setFlag(true)
      expect(larkConnectorOn()).toBe(true)
      await setFlag(false)
      expect(larkConnectorOn()).toBe(false)
      await setFlag(false)
      expect(larkConnectorOn()).toBe(false)
      await setFlag(null)
      expect(larkConnectorOn()).toBe(true)
      expect(seen).toEqual([false, true])
    } finally {
      unwatch()
    }
  })
})
