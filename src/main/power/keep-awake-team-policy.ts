import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/epsilonkit-profiles/epsilonkit-cloud-team-policy'
import { isTeamFeatureBlocked } from '../epsilonkit-profiles/cloud-auth/active-team-capabilities'

export function isKeepAwakeBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.keepAwake)
}
