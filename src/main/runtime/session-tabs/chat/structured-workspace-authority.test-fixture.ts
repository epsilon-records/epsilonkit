import type { EpsilonKitRuntimeService } from '../../epsilonkit-runtime'

export const availableRevealWorkspace: EpsilonKitRuntimeService['prepareStructuredAgentSessionRevealWorkspace'] =
  async () => ({
    current: () => true,
    check: () => {},
    release: Object.assign(() => {}, { isCurrent: () => true })
  })
