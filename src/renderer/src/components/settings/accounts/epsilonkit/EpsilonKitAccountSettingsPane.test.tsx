// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { EpsilonKitProfileAuthStatus } from '../../../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { EpsilonKitAccountSettingsPane } from './EpsilonKitAccountSettingsPane'

const SIGNED_IN_AUTH: EpsilonKitProfileAuthStatus = {
  activeProfileId: 'local-default',
  configured: true,
  state: 'connected',
  persistence: 'encrypted',
  cloud: {
    cloudProfileId: 'cloud-1',
    userId: 'user-1',
    email: 'pat@example.com',
    displayName: 'Pat Rivera',
    linkedAt: 1
  }
}

beforeEach(() => {
  vi.stubGlobal('api', {
    epsilonkitProfiles: {
      authStatus: vi.fn().mockResolvedValue(SIGNED_IN_AUTH)
    }
  })
  useAppStore.setState({
    epsilonkitProfileAuthStatus: SIGNED_IN_AUTH,
    epsilonkitProfileAuthStatusError: null
  })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({
    epsilonkitProfileAuthStatus: null,
    epsilonkitProfileAuthStatusError: null
  })
  vi.unstubAllGlobals()
})

describe('EpsilonKitAccountSettingsPane', () => {
  it('shows the signed-in account details and sign-out button without a Connected pill', async () => {
    render(<EpsilonKitAccountSettingsPane />)

    expect(await screen.findByText('Pat Rivera')).toBeTruthy()
    expect(screen.getByText('pat@example.com')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.queryByText('Connected')).toBeNull()
  })
})
