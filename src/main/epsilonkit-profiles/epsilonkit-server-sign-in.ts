import {
  isEpsilonKitAccountApprovalPrompt,
  type EpsilonKitAccountServerStatus,
  type EpsilonKitAccountSignInIntent,
  type EpsilonKitAccountSignInPrompt,
  type EpsilonKitAccountSignInStatus
} from '../../shared/epsilonkit-account-server-sign-in'
import { CallerOwnedSignInFlows } from '../runtime/caller-owned-sign-in-flows'
import { readEpsilonKitAccountStorage, toServerStatus } from './epsilonkit-account-server-status'
import { onEpsilonKitCloudSessionInvalidated } from './cloud-session/profile-cloud-session-invalidation'
import {
  intentOf,
  runServerSignIn,
  type EpsilonKitServerSignInDeps,
  type SignInCode,
  type SignInProvider,
  type SignInResult
} from './epsilonkit-server-sign-in-run'
import { ellipsizeCodeUnits } from '../../shared/text/surrogate-safe-text-slice'

export type { EpsilonKitServerSignInDeps } from './epsilonkit-server-sign-in-run'

const DAILY_REFRESH_MS = 24 * 60 * 60 * 1000
const MAX_ERROR_CHARS = 600

/** Lets a client that can run commands on this host sign its EpsilonKit account in or out.
 * The host makes and keeps the PKCE verifier; the client only relays the one-time code. */
export class EpsilonKitServerSignIn {
  private readonly flows: CallerOwnedSignInFlows<
    SignInProvider,
    EpsilonKitAccountSignInPrompt,
    SignInCode,
    SignInResult
  >
  private readonly listeners = new Set<(status: EpsilonKitAccountServerStatus) => void>()
  private readonly stopInvalidation: () => void
  private dailyRefresh: ReturnType<typeof setInterval> | null = null

  constructor(private readonly deps: EpsilonKitServerSignInDeps) {
    this.flows = new CallerOwnedSignInFlows(
      (provider, channel) => runServerSignIn(this.deps, provider, channel, () => this.publish()),
      {
        acceptsPrompt: () => true,
        // An approve-in-browser flow finishes from EpsilonKit Cloud; nothing is pasted into it.
        acceptsCode: (prompt) => prompt !== undefined && !isEpsilonKitAccountApprovalPrompt(prompt),
        describeFailure: (message) => ({ error: ellipsizeCodeUnits(message, MAX_ERROR_CHARS) }),
        busyMessage: 'Another device is signing this server in. Finish or cancel it there first.',
        // Newest wins: a browser page another device left open never blocks signing in from here.
        supersedes: (running, next) =>
          running.provider.endsWith(':approve') &&
          running.phase === 'waiting' &&
          next.endsWith(':approve')
      }
    )
    const stopInvalidation = onEpsilonKitCloudSessionInvalidated(() => this.publish())
    // The desktop window signs out through the account service directly, not through signOut() here.
    const stopSignOutWatch = deps.account.onSignOutStarted?.(() => this.cancelActive())
    this.stopInvalidation = () => {
      stopInvalidation()
      stopSignOutWatch?.()
    }
  }

  status(): EpsilonKitAccountServerStatus {
    return toServerStatus(this.deps.account.getAuthStatus(), readEpsilonKitAccountStorage())
  }

  onChanged(listener: (status: EpsilonKitAccountServerStatus) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  startSignIn(
    owner: string,
    intent: EpsilonKitAccountSignInIntent,
    options: { approveInBrowser?: boolean } = {}
  ): EpsilonKitAccountSignInStatus {
    return toWire(this.flows.start(owner, options.approveInBrowser ? `${intent}:approve` : intent))
  }

  async waitSignIn(
    owner: string,
    flowId: string,
    afterRevision: number,
    signal?: AbortSignal
  ): Promise<EpsilonKitAccountSignInStatus> {
    return toWire(await this.flows.wait(owner, flowId, afterRevision, signal))
  }

  completeSignIn(owner: string, flowId: string, code: SignInCode): EpsilonKitAccountSignInStatus {
    return toWire(this.flows.submitCode(owner, flowId, code))
  }

  async cancelSignIn(owner: string, flowId: string): Promise<EpsilonKitAccountSignInStatus> {
    return toWire(await this.flows.cancel(owner, flowId))
  }

  async selectOrg(orgId: string): Promise<EpsilonKitAccountServerStatus> {
    const result = await this.deps.account.selectOrg(orgId)
    if (result.status === 'failed') {
      throw new Error(result.error)
    }
    if (result.status !== 'selected') {
      throw new Error('Sign this server in again to change its organization.')
    }
    return this.publish()
  }

  private cancelActive(): void {
    const pending = this.flows.activeFlow()
    if (pending) {
      void this.flows.cancel(pending.owner, pending.flowId)
    }
  }

  async signOut(): Promise<EpsilonKitAccountServerStatus> {
    // A sign-in still waiting for its code must not land after the sign-out.
    const pending = this.flows.activeFlow()
    if (pending) {
      await this.flows.cancel(pending.owner, pending.flowId)
    }
    await this.deps.account.signOut()
    console.info('[epsilonkit-account] Signed out')
    return this.publish()
  }

  /** Keeps an idle server's 30-day sliding session alive; a busy one refreshes on demand anyway. */
  startDailyRefresh(): void {
    if (this.dailyRefresh) {
      return
    }
    this.dailyRefresh = setInterval(() => void this.refreshIfSignedIn(), DAILY_REFRESH_MS)
    this.dailyRefresh.unref?.()
  }

  async refreshIfSignedIn(): Promise<void> {
    if (this.deps.account.getAuthStatus().state !== 'connected') {
      return
    }
    const result = await this.deps.account.refreshAuth().catch(() => null)
    if (result?.status === 'reconnect-required') {
      console.info('[epsilonkit-account] Session expired; sign in again')
      this.publish()
    }
  }

  dispose(): void {
    if (this.dailyRefresh) {
      clearInterval(this.dailyRefresh)
      this.dailyRefresh = null
    }
    this.stopInvalidation()
    this.listeners.clear()
  }

  private publish(): EpsilonKitAccountServerStatus {
    const status = this.status()
    for (const listener of this.listeners) {
      listener(status)
    }
    return status
  }
}

function toWire(
  status: Omit<EpsilonKitAccountSignInStatus, 'provider'> & { provider: SignInProvider }
): EpsilonKitAccountSignInStatus {
  return { ...status, provider: intentOf(status.provider) }
}

export {
  getEpsilonKitServerSignIn,
  installEpsilonKitServerSignIn,
  epsilonkitAccountRuntimeCapabilities,
  resolveEpsilonKitServerSignIn
} from './epsilonkit-server-sign-in-slot'
