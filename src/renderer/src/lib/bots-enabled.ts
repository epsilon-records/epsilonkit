// Whether bots are on: the user's setting, unless their EpsilonKit Cloud team blocks them. Kept apart from the bot
// catalog so workspace activation and the app rail can read it without importing the catalog (which imports them).
import type { AppState } from '@/store/types'
import {
  isEpsilonKitCloudTeamFeatureBlocked,
  ORCA_CLOUD_TEAM_POLICY_FLAGS
} from '../../../shared/epsilonkit-profiles/epsilonkit-cloud-team-policy'

export function selectBotsEnabled(
  state: Pick<AppState, 'settings' | 'epsilonkitProfileAuthStatus'>
): boolean {
  return (
    state.settings?.botsEnabled !== false &&
    !isEpsilonKitCloudTeamFeatureBlocked(
      state.epsilonkitProfileAuthStatus,
      ORCA_CLOUD_TEAM_POLICY_FLAGS.bots
    )
  )
}
