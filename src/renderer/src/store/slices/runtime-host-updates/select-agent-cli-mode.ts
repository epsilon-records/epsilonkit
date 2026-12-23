import type { AppState } from '../../types'
import {
  agentCliPolicy,
  effectiveAgentCliUpdateMode
} from '../../../../../shared/updater/agent-cli-update-mode'

export function selectAgentCliMode({ settings, epsilonkitProfileAuthStatus }: AppState) {
  return effectiveAgentCliUpdateMode(settings, agentCliPolicy(epsilonkitProfileAuthStatus))
}
