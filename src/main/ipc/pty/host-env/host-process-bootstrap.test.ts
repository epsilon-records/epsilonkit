import { expect, it } from 'vitest'
import {
  claimHostMallocTunables,
  dropInheritedEpsilonKitIdentityEnv,
  withHostProcessBootstrap
} from './host-process-bootstrap'
import { stripInheritedEpsilonKitIdentityEnv } from './inherited-epsilonkit-identity-env'

it('rejects copied and expired tokens before changing the host environment', () => {
  const env = { ORCA_PANE_KEY: 'pane', ORCA_HOST_MALLOC_TUNABLES: 'host', GLIBC_TUNABLES: 'host' }
  const original = { ...env }
  const expired = withHostProcessBootstrap(
    'daemon-entry',
    (host) => {
      expect(() => dropInheritedEpsilonKitIdentityEnv({ ...host })).toThrow()
      expect(() => claimHostMallocTunables({ ...host })).toThrow()
      return host
    },
    env
  )
  expect(() => dropInheritedEpsilonKitIdentityEnv(expired)).toThrow()
  expect(() => claimHostMallocTunables(expired)).toThrow()
  expect(env).toEqual(original)
})

it('sanitizes a fresh Windows child map and keeps standalone user shim overrides', () => {
  const env = Object.freeze({
    EpsilonKit_Pane_Key: 'pane',
    epsilonkit_agent_teams_team_id: 'team',
    EpsilonKit_Agent_Teams_Shim_Bin: 'shim',
    PaTh: 'bin'
  })
  expect(stripInheritedEpsilonKitIdentityEnv(env, 'win32')).toEqual({ PaTh: 'bin' })
  const override = { EpsilonKit_Agent_Teams_Shim_Bin: 'mine' }
  const child = stripInheritedEpsilonKitIdentityEnv(override, 'win32')
  expect(child).toEqual(override)
  expect(child).not.toBe(override)
  expect(stripInheritedEpsilonKitIdentityEnv(env, 'linux')).toEqual(env)
})
