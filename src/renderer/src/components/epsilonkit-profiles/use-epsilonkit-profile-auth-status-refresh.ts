import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'

/** Re-read auth on surface mount unless a read just landed; retain the cached display while fetching. */
export function useEpsilonKitProfileAuthStatusRefresh(): void {
  const fetchAuthStatus = appStoreActions.fetchEpsilonKitProfileAuthStatus
  useEffect(() => {
    void fetchAuthStatus('mount')
  }, [fetchAuthStatus])
}
