import { afterEach, expect, it, vi } from 'vitest'
import type { EpsilonKitCloudCapabilities } from '../../../shared/epsilonkit-profiles/epsilonkit-cloud-capabilities'
import type { EpsilonKitCloudSession } from '../cloud-session/profile-cloud-session-store'
import { getEpsilonKitCloudAuthConfig } from './profile-cloud-auth-config'
import {
  refreshEpsilonKitCloudCapabilities,
  refreshEpsilonKitCloudSession,
  uploadDesktopReportAfterCapabilityRefresh
} from './profile-cloud-client'

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  hasAppEnvironment: () => true,
  getAppEnvironment: () => ({ getVersion: () => '4.2.0' })
}))
vi.mock('../../plugins/catalog/required-plugin-failures', () => ({
  getRequiredPluginFailureHeader: () => 'acme.theme'
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps device data off authorization requests and only uploads after fresh opt-in', async () => {
  const configState = getEpsilonKitCloudAuthConfig(
    { ORCA_CLOUD_API_URL: 'https://auth.example.test', ORCA_CLOUD_CLIENT_ID: 'epsilonkit-desktop' },
    false
  )
  if (!configState.configured) {
    throw new Error('Missing fixture config')
  }
  const { config } = configState
  const optedIn: EpsilonKitCloudCapabilities = {
    flags: { team_settings: true, 'desktop.deviceReporting': true },
    refreshedAt: 1,
    teamPolicy: { orgIds: ['org_team'], reportingOrgIds: ['org_team'] }
  }
  const session: EpsilonKitCloudSession = {
    accessToken: 'fixture-access',
    refreshToken: 'fixture-refresh',
    expiresAt: 10_000,
    capabilities: optedIn
  }
  const cloud = { cloudProfileId: 'desktop', userId: 'member', email: 'member@example.test' }
  const sent: Headers[] = []
  let capabilities: EpsilonKitCloudCapabilities = optedIn
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    sent.push(new Headers(request.headers))
    return Response.json({ ...session, cloud, capabilities })
  })

  vi.useFakeTimers({ toFake: ['Date'], now: 10000 })
  const rotated = await refreshEpsilonKitCloudSession(config, session)
  expect(rotated.capabilities.refreshedAtSource).toBe('server')
  expect(rotated.capabilities.receivedAt).toBe(10000)
  for (const teamPolicy of [
    undefined,
    { orgIds: ['org_team'] },
    { orgIds: ['org_team'], reportingOrgIds: [] }
  ]) {
    capabilities = teamPolicy ? { ...optedIn, teamPolicy } : { flags: {}, refreshedAt: 2 }
    const fresh = await refreshEpsilonKitCloudCapabilities(config, session)
    await uploadDesktopReportAfterCapabilityRefresh(config, session, fresh.capabilities)
  }
  capabilities = { ...optedIn, flags: { team_settings: true } }
  const legacy = await refreshEpsilonKitCloudCapabilities(config, session)
  await uploadDesktopReportAfterCapabilityRefresh(config, session, legacy.capabilities)
  expect(sent).toHaveLength(5)
  for (const headers of sent) {
    expect(headers.has('x-eki-client')).toBe(false)
    expect(headers.has('x-epsilonkit-app-version')).toBe(false)
    expect(headers.has('x-epsilonkit-required-plugin-failures')).toBe(false)
  }

  capabilities = optedIn
  const fresh = await refreshEpsilonKitCloudCapabilities(config, session)
  await uploadDesktopReportAfterCapabilityRefresh(config, session, fresh.capabilities)
  expect(sent).toHaveLength(7)
  const [authorizationCheck, report] = sent.slice(5)
  expect(authorizationCheck?.has('x-eki-client')).toBe(false)
  expect(report?.get('x-eki-client')).toMatch(/^v=4\.2\.0; os=/)
  expect(report?.get('x-epsilonkit-required-plugin-failures')).toBe('acme.theme')
  expect(report?.get('authorization')).toBe('Bearer fixture-access')
  const repeated = await refreshEpsilonKitCloudSession(config, {
    ...session,
    capabilities: { ...rotated.capabilities, receivedAt: 123 }
  })
  expect(repeated.capabilities.receivedAt).toBe(123)
})

it('ignores forged provenance and isolates unknown CLI values from other policies', async () => {
  const state = getEpsilonKitCloudAuthConfig(
    { ORCA_CLOUD_API_URL: 'https://auth.example.test', ORCA_CLOUD_CLIENT_ID: 'epsilonkit-desktop' },
    false
  )
  if (!state.configured) {
    throw new Error('Missing fixture config')
  }
  const capabilities = {
    flags: { team_settings: true },
    refreshedAt: 0,
    receivedAt: 2,
    refreshedAtSource: 'server',
    teamPolicy: { orgIds: ['o'], agentCliUpdateMode: 'future', disableUpdates: true }
  }
  vi.stubGlobal('fetch', async () => Response.json({ capabilities }))
  const { capabilities: fresh } = await refreshEpsilonKitCloudCapabilities(state.config, {
    accessToken: 'a',
    refreshToken: 'r',
    expiresAt: 1,
    capabilities: { flags: {}, refreshedAt: 1 }
  })
  expect(fresh).toMatchObject({
    refreshedAtSource: 'fallback',
    receivedAt: fresh.refreshedAt,
    teamPolicy: { disableUpdates: true, agentCliUpdateMode: 'unknown' }
  })
  expect(fresh.receivedAt).toBeGreaterThan(2)
})
