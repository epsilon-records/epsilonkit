import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/epsilonkit-profiles/epsilonkit-cloud-team-policy'
import { isTeamFeatureBlocked } from '../epsilonkit-profiles/cloud-auth/active-team-capabilities'

/** Blocked means audio and dictated text stay on this computer: local speech models only. */
export const CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR = 'dictation_cloud_blocked_by_team'

export const CLOUD_VOICE_BLOCKED_BY_TEAM =
  'Cloud speech models are turned off by your team. Choose a model that runs on the computer in Settings > Voice.'

export function voiceBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.cloudVoice)
}

export function assertTeamAllowsCloudVoice(): void {
  if (voiceBlockedByTeam()) {
    throw new Error(CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR)
  }
}
