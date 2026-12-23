import { defineMethod, defineStreamingMethod, type RpcContext } from '../core'
import { rpcCallerOperationKey } from '../callers/rpc-caller-identity'
import type { EpsilonKitServerSignIn } from '../../../epsilonkit-profiles/epsilonkit-server-sign-in'
import { resolveEpsilonKitServerSignIn } from '../../../epsilonkit-profiles/epsilonkit-server-sign-in-slot'
import {
  EpsilonKitAccountSelectOrgParams,
  EpsilonKitAccountSignInCompleteParams,
  EpsilonKitAccountSignInFlowParams,
  EpsilonKitAccountSignInStartParams,
  EpsilonKitAccountSignInWaitParams,
  EpsilonKitAccountUnsubscribeParams
} from '../../../../shared/rpc-contract/epsilonkit-account-params'

// Per-process counter: same-millisecond subscriptions must not evict each other's cleanup.
let subscriptionSeq = 0

async function server(): Promise<EpsilonKitServerSignIn> {
  const installed = await resolveEpsilonKitServerSignIn()
  if (!installed) {
    throw new Error(
      'Signing in to EpsilonKit is not available on this host. Update EpsilonKit on it.'
    )
  }
  return installed
}

function flowOwner({ caller }: Pick<RpcContext, 'caller'>): string {
  if (!caller) {
    throw new Error('This client cannot sign this host in.')
  }
  return rpcCallerOperationKey(caller)
}

// `workspace`: anyone who can run commands here could run the sign-in in a terminal anyway.
export const ORCA_ACCOUNT_METHODS = [
  defineMethod({
    name: 'epsilonkitAccount.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).status()
  }),
  defineMethod({
    name: 'epsilonkitAccount.signIn.start',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountSignInStartParams,
    handler: async ({ switchAccount, approveInBrowser }, ctx) =>
      (await server()).startSignIn(flowOwner(ctx), switchAccount ? 'switch-account' : 'sign-in', {
        approveInBrowser
      })
  }),
  defineMethod({
    name: 'epsilonkitAccount.signIn.wait',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountSignInWaitParams,
    handler: async ({ flowId, afterRevision }, ctx) =>
      (await server()).waitSignIn(flowOwner(ctx), flowId, afterRevision, ctx.signal)
  }),
  defineMethod({
    name: 'epsilonkitAccount.signIn.complete',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountSignInCompleteParams,
    handler: async ({ flowId, code, state, redirectUri }, ctx) =>
      (await server()).completeSignIn(flowOwner(ctx), flowId, { code, state, redirectUri })
  }),
  defineMethod({
    name: 'epsilonkitAccount.signIn.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountSignInFlowParams,
    handler: async ({ flowId }, ctx) => (await server()).cancelSignIn(flowOwner(ctx), flowId)
  }),
  defineMethod({
    name: 'epsilonkitAccount.selectOrg',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountSelectOrgParams,
    handler: async ({ orgId }) => (await server()).selectOrg(orgId)
  }),
  defineMethod({
    name: 'epsilonkitAccount.signOut',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).signOut()
  }),
  defineStreamingMethod({
    name: 'epsilonkitAccount.subscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime, connectionId }, emit) => {
      const account = await server()
      await new Promise<void>((resolve) => {
        const unsubscribe = account.onChanged((status) => emit({ type: 'status', status }))
        const subscriptionId = `epsilonkit-account-${connectionId ?? 'inproc'}-${++subscriptionSeq}`
        runtime.registerSubscriptionCleanup(
          subscriptionId,
          () => {
            unsubscribe()
            emit({ type: 'end' })
            resolve()
          },
          connectionId
        )
        emit({ type: 'ready', subscriptionId, status: account.status() })
      })
    }
  }),
  defineMethod({
    name: 'epsilonkitAccount.unsubscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: EpsilonKitAccountUnsubscribeParams,
    handler: async ({ subscriptionId }, { runtime }) => {
      runtime.cleanupSubscription(subscriptionId)
      return { unsubscribed: true }
    }
  })
]
