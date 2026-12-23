import { describe, expect, it } from 'vitest'
import type { EpsilonKitProfileCloudSummary } from '../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { appRailAccount } from './AppRailAccountMenu'

const CLOUD: EpsilonKitProfileCloudSummary = {
  cloudProfileId: 'c1',
  userId: 'u1',
  email: 'alex@example.com',
  displayName: 'Alex Chen',
  linkedAt: 1
}

describe('appRailAccount', () => {
  it('prefers the display name, then the email, then the fallback', () => {
    expect(appRailAccount(CLOUD, 'EpsilonKit account')).toEqual({
      name: 'Alex Chen',
      email: 'alex@example.com',
      initial: 'A'
    })
    expect(appRailAccount({ ...CLOUD, displayName: '  ' }, 'EpsilonKit account').name).toBe(
      'alex@example.com'
    )
    expect(appRailAccount(undefined, 'EpsilonKit account')).toEqual({
      name: 'EpsilonKit account',
      email: undefined,
      initial: 'O'
    })
  })
})
