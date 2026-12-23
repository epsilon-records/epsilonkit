import type {
  EpsilonKitAccountApprovalPrompt,
  EpsilonKitAccountServerStatus
} from '../../../shared/epsilonkit-account-server-sign-in'

export type BotHostSignInView =
  | { phase: 'idle' }
  | { phase: 'starting' }
  | { phase: 'waiting'; prompt: EpsilonKitAccountApprovalPrompt }
  | { phase: 'failed'; error: string }

export type HostEntry = {
  status: EpsilonKitAccountServerStatus | null
  // A read has finished, so a null status means unknown rather than not read yet.
  settled: boolean
  reading: Promise<boolean> | null
  signIn: BotHostSignInView
  // The flow this window started; a newer start or a cancel replaces it.
  flowId: string | null
  // Bumped on start/cancel so a start reply arriving after cancel is cancelled instead of followed.
  startAttempt: number
}
