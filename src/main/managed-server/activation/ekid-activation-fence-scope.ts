// Resumed stale holders must prove their generation on-host before every step, preventing writes or release under a successor's fence.
import { AsyncLocalStorage } from 'node:async_hooks'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'

export const EKID_FENCE_OWNER_FILENAME = '.orca-fence-owner'
export const EKID_FENCE_LOST_MARKER = '__EKID_FENCE_LOST__'
/** EX_TEMPFAIL: this superseded generation cannot retry its step. */
export const EKID_FENCE_LOST_EXIT = 75

export type EkidFence = { lockDir: string; token: string }

const scope = new AsyncLocalStorage<EkidFence>()

export function runWithEkidFence<T>(fence: EkidFence, run: () => Promise<T>): Promise<T> {
  return scope.run(fence, run)
}

export function currentEkidFence(): EkidFence | null {
  return scope.getStore() ?? null
}

export class EkidFenceLostError extends Error {
  constructor() {
    super(
      "This run's activation fence was taken over by another run, so it stopped before changing the host."
    )
    this.name = 'EkidFenceLostError'
  }
}

export function posixEkidFenceOwnedTest(fence: EkidFence): string {
  const owner = quotePosixShell(
    `${fence.lockDir.replace(/\/+$/u, '')}/${EKID_FENCE_OWNER_FILENAME}`
  )
  return `[ "$(cat ${owner} 2>/dev/null)" = ${quotePosixShell(fence.token)} ]`
}

export function posixEkidFenceGuard(fence: EkidFence): string {
  return `${posixEkidFenceOwnedTest(fence)} || { echo ${EKID_FENCE_LOST_MARKER}; exit ${EKID_FENCE_LOST_EXIT}; };`
}

/** Use exit status and stdout; error messages quote commands containing the marker even when no guard failed. */
export function isEkidFenceLost(error: unknown): boolean {
  if (!isSshCommandExitError(error)) {
    return false
  }
  // `powershell -Command` reports any nonzero native exit as 1.
  const exited = error.exitCode === EKID_FENCE_LOST_EXIT || error.exitCode === 1
  return exited && error.stdout.trim().split(/\r?\n/u).at(-1) === EKID_FENCE_LOST_MARKER
}
