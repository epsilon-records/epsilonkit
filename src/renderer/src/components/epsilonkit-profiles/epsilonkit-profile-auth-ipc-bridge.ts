import { toast } from 'sonner'
import { useAppStore } from '../../store'
import { SIGN_IN_FAILED_TOAST_ID } from '../../store/slices/epsilonkit-profiles/epsilonkit-sign-in-failed-toast-id'
import { subscribeAppStoreKeys } from '../../store/use-app-store-keys'

export function registerEpsilonKitProfileAuthIpcBridge(unsubs: (() => void)[]): void {
  const api = window.api.epsilonkitProfiles
  let wasConnected = useAppStore.getState().epsilonkitProfileAuthStatus?.state === 'connected'
  unsubs.push(
    subscribeAppStoreKeys(['epsilonkitProfileAuthStatus'], () => {
      const connected = useAppStore.getState().epsilonkitProfileAuthStatus?.state === 'connected'
      // Why: the failed sign-in toast has no timeout, so any route that signs in must clear it.
      if (connected && !wasConnected) {
        toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
      }
      wasConnected = connected
    })
  )
  if (typeof api?.onAuthStatusChanged === 'function') {
    unsubs.push(
      api.onAuthStatusChanged(() => {
        void useAppStore.getState().fetchEpsilonKitProfileAuthStatus()
      })
    )
  }
  if (typeof api?.onSignInProgressChanged === 'function') {
    // Why: a sign-in can already be in flight when this window loads; a later event or teardown wins.
    let ignoreSnapshot = false
    const unsubscribe = api.onSignInProgressChanged((progress) => {
      ignoreSnapshot = true
      useAppStore.setState({ epsilonkitProfileSignInProgress: progress })
    })
    unsubs.push(() => {
      ignoreSnapshot = true
      unsubscribe()
    })
    void Promise.resolve()
      .then(() => api.signInProgress())
      .then((progress) => {
        if (!ignoreSnapshot) {
          useAppStore.setState({ epsilonkitProfileSignInProgress: progress ?? null })
        }
      })
      .catch(() => {})
  }
}
