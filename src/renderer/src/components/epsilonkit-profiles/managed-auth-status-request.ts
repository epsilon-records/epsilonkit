import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export function useManagedAuthStatus() {
  const authStatus = useAppStoreKey('epsilonkitProfileAuthStatus')
  const authStatusError = useAppStoreKey('epsilonkitProfileAuthStatusError')
  const retrying = useAppStoreKey('epsilonkitProfileAuthStatusLoading')

  useEffect(() => {
    if (authStatus === null && !authStatusError) {
      void appStoreActions.fetchEpsilonKitProfileAuthStatus('initial')
    }
  }, [authStatus, authStatusError])

  return {
    authStatus,
    authStatusError,
    retrying,
    retry: () => {
      void appStoreActions.fetchEpsilonKitProfileAuthStatus('retry')
    }
  }
}
