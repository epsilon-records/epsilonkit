import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedTrustedEpsilonKitHooks } from '../../../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import { RuntimeRpcCallError } from '../rpc/calls/runtime-rpc-result'
import { replaceRuntimeEnvironmentRevisions } from '../rpc/environment-revisions/runtime-environment-revision'

const callRuntimeRpcMock = vi.fn()

vi.mock('../rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (...args: unknown[]) => callRuntimeRpcMock(...args)
}))

import {
  mutatePairedHostEpsilonKitHookTrust,
  readPairedHostEpsilonKitHookTrust,
  subscribePairedHostEpsilonKitHookTrust
} from './remote-epsilonkit-hook-trust'

describe('paired host epsilonkit.yaml hook trust concurrency invariants', () => {
  beforeEach(() => {
    callRuntimeRpcMock.mockReset()
    replaceRuntimeEnvironmentRevisions([
      { id: 'env-serialize', createdAt: 1 },
      { id: 'env-stale-read', createdAt: 1 },
      { id: 'env-repair', createdAt: 1 }
    ])
  })

  it('serializes concurrent legacy fallback writes so neither mutation clobbers the other', async () => {
    let serverTrust: PersistedTrustedEpsilonKitHooks = {}
    const firstGetGate = Promise.withResolvers<void>()
    let firstGetReached = false
    let getCount = 0

    callRuntimeRpcMock.mockImplementation(
      async (
        target: { kind: 'environment'; environmentId: string },
        method: string,
        params: unknown
      ) => {
        if (method === 'ui.mutateEpsilonKitHookTrust') {
          throw new RuntimeRpcCallError(
            {
              id: 'req-1',
              ok: false,
              error: { code: 'method_not_found', message: 'Unknown method' }
            },
            target
          )
        }
        if (method === 'ui.get') {
          getCount += 1
          const snapshot = { ...serverTrust }
          if (getCount === 1) {
            firstGetReached = true
            await firstGetGate.promise
          }
          return { ui: { trustedEpsilonKitHooks: snapshot } }
        }
        if (method === 'ui.set') {
          if (
            typeof params !== 'object' ||
            params === null ||
            !('trustedEpsilonKitHooks' in params) ||
            typeof params.trustedEpsilonKitHooks !== 'object' ||
            params.trustedEpsilonKitHooks === null
          ) {
            throw new Error('Missing trustedEpsilonKitHooks payload')
          }
          serverTrust = { ...params.trustedEpsilonKitHooks }
          return { ui: { trustedEpsilonKitHooks: serverTrust } }
        }
        throw new Error(`Unexpected method: ${method}`)
      }
    )

    const hostId = 'runtime:env-serialize' as const
    const writeA = mutatePairedHostEpsilonKitHookTrust(hostId, {
      action: 'alwaysTrust',
      repoId: 'repo-a'
    })
    const writeB = mutatePairedHostEpsilonKitHookTrust(hostId, {
      action: 'alwaysTrust',
      repoId: 'repo-b'
    })

    await vi.waitFor(() => {
      expect(firstGetReached).toBe(true)
    })
    firstGetGate.resolve()

    await Promise.all([writeA, writeB])
    expect(Object.keys(serverTrust).toSorted()).toEqual(['repo-a', 'repo-b'])
  })

  it('prevents an in-flight read started before a write from overwriting fresh written state', async () => {
    const staleReadGate = Promise.withResolvers<unknown>()
    let staleReadStarted = false
    const freshTrust: PersistedTrustedEpsilonKitHooks = { 'repo-x': { all: { approvedAt: 42 } } }

    callRuntimeRpcMock.mockImplementation(async (_target: unknown, method: string) => {
      if (method === 'ui.get') {
        staleReadStarted = true
        return await staleReadGate.promise
      }
      if (method === 'ui.mutateEpsilonKitHookTrust') {
        return { ui: { trustedEpsilonKitHooks: freshTrust } }
      }
      throw new Error(`Unexpected method: ${method}`)
    })

    const hostId = 'runtime:env-stale-read' as const
    const observed: (PersistedTrustedEpsilonKitHooks | null)[] = []
    const unsubscribe = subscribePairedHostEpsilonKitHookTrust(hostId, (trust) => {
      observed.push(trust)
    })

    const staleReadPromise = readPairedHostEpsilonKitHookTrust(hostId, { background: true })
    await vi.waitFor(() => {
      expect(staleReadStarted).toBe(true)
    })

    // Write finishes while the earlier ui.get is still in flight; the reader re-reads fresh state.
    let getCalls = 0
    callRuntimeRpcMock.mockImplementation(async (_target: unknown, method: string) => {
      if (method === 'ui.get') {
        getCalls += 1
        return { ui: { trustedEpsilonKitHooks: freshTrust } }
      }
      if (method === 'ui.mutateEpsilonKitHookTrust') {
        return { ui: { trustedEpsilonKitHooks: freshTrust } }
      }
      throw new Error(`Unexpected method: ${method}`)
    })
    await mutatePairedHostEpsilonKitHookTrust(hostId, { action: 'alwaysTrust', repoId: 'repo-x' })
    staleReadGate.resolve({ ui: { trustedEpsilonKitHooks: {} } })

    const readResult = await staleReadPromise
    unsubscribe()

    expect(getCalls).toBe(1)
    expect(readResult).toEqual(freshTrust)
    expect(observed.at(-1)).toEqual(freshTrust)
  })

  it('invalidates cached trust and notifies subscribers with null when a paired environment is re-paired', async () => {
    const hostId = 'runtime:env-repair' as const
    callRuntimeRpcMock.mockResolvedValue({
      ui: { trustedEpsilonKitHooks: { 'repo-1': { all: { approvedAt: 10 } } } }
    })

    const observed: (PersistedTrustedEpsilonKitHooks | null)[] = []
    const unsubscribe = subscribePairedHostEpsilonKitHookTrust(hostId, (trust) => {
      observed.push(trust)
    })

    await readPairedHostEpsilonKitHookTrust(hostId)
    expect(observed).toEqual([{ 'repo-1': { all: { approvedAt: 10 } } }])

    replaceRuntimeEnvironmentRevisions([{ id: 'env-repair', createdAt: 2 }])
    expect(observed).toEqual([{ 'repo-1': { all: { approvedAt: 10 } } }, null])
    unsubscribe()
  })
})
