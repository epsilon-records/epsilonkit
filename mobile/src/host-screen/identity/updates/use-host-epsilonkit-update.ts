import { useCallback, useSyncExternalStore } from 'react'
import {
  readHostEpsilonKitUpdateState,
  subscribeHostEpsilonKitUpdate,
  subscribeHostEpsilonKitUpdates,
  type HostEpsilonKitUpdate
} from './host-epsilonkit-update'

/** The version a restart the phone asked for is heading to, while the computer is away. */
export function useHostEpsilonKitRestartingTo(key: string): string | null {
  const restartingTo = (): string | null => {
    const entry = readHostEpsilonKitUpdateState(key).entry
    return entry?.phase === 'restarting' ? entry.targetVersion : null
  }
  return useSyncExternalStore(useKeySubscription(key), restartingTo, restartingTo)
}

/** The keys among these whose update passes `due`, joined by newlines: a string, so only a change in
 *  that set re-renders. */
export function useDueHostEpsilonKitUpdateKeys(
  keys: readonly string[],
  due: (update: HostEpsilonKitUpdate) => boolean
): string {
  const dueKeys = (): string =>
    keys.filter((key) => due(readHostEpsilonKitUpdateState(key))).join('\n')
  return useSyncExternalStore(subscribeHostEpsilonKitUpdates, dueKeys, dueKeys)
}

export function useHostEpsilonKitUpdate(key: string): HostEpsilonKitUpdate {
  const snapshot = (): HostEpsilonKitUpdate => readHostEpsilonKitUpdateState(key)
  return useSyncExternalStore(useKeySubscription(key), snapshot, snapshot)
}

function useKeySubscription(key: string): (listener: () => void) => () => void {
  return useCallback((listener: () => void) => subscribeHostEpsilonKitUpdate(key, listener), [key])
}
