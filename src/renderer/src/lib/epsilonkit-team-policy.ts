import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isEpsilonKitCloudTeamFeatureBlocked,
  type EpsilonKitCloudTeamFeatureFlag
} from '../../../shared/epsilonkit-profiles/epsilonkit-cloud-team-policy'

export function useEpsilonKitTeamFeatureBlocked(flag: EpsilonKitCloudTeamFeatureFlag): boolean {
  return useAppStoreKey('epsilonkitProfileAuthStatus', (epsilonkitProfileAuthStatus) =>
    isEpsilonKitCloudTeamFeatureBlocked(epsilonkitProfileAuthStatus, flag)
  )
}
