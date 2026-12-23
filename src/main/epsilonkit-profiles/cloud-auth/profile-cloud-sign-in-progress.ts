import type { EpsilonKitCloudSignInProgress } from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'

type ProgressListener = (progress: EpsilonKitCloudSignInProgress | null) => void

// Only the newest attempt owns progress; late updates from older attempts are ignored.
let current: { attempt: number; link: string | null; cancel: () => void } | null = null
const listeners = new Set<ProgressListener>()

function snapshot(): EpsilonKitCloudSignInProgress | null {
  return current ? { link: current.link } : null
}

function update(next: typeof current): void {
  current = next
  const progress = snapshot()
  for (const listener of listeners) {
    try {
      listener(progress)
    } catch (error) {
      console.warn('[epsilonkit-profiles] Sign-in progress listener failed:', error)
    }
  }
}

export function getEpsilonKitCloudSignInProgress(): EpsilonKitCloudSignInProgress | null {
  return snapshot()
}

export function onEpsilonKitCloudSignInProgressChanged(listener: ProgressListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function startEpsilonKitCloudSignInProgress(attempt: number, cancel: () => void): void {
  update({ attempt, link: null, cancel })
}

export function setEpsilonKitCloudSignInLink(attempt: number, link: string | null): void {
  if (current?.attempt === attempt && current.link !== link) {
    update({ ...current, link })
  }
}

export function endEpsilonKitCloudSignInProgress(attempt?: number): void {
  if (current && (attempt === undefined || current.attempt === attempt)) {
    update(null)
  }
}

export function cancelEpsilonKitCloudSignIn(): void {
  current?.cancel()
}
