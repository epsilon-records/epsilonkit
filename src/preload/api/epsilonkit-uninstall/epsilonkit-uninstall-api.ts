import type {
  EpsilonKitUninstallCommitPlanResult,
  EpsilonKitUninstallFinishAction,
  EpsilonKitUninstallPlan,
  EpsilonKitUninstallRunStepArgs,
  EpsilonKitUninstallStep
} from '../../../shared/uninstall/epsilonkit-uninstall-types'

export type EpsilonKitUninstallApi = {
  /** Reopening Settings replays the result of a completed cleanup. */
  getPlan: () => Promise<EpsilonKitUninstallPlan & { completed?: true }>
  /** Revalidate and run the entire confirmed plan, or ask to reconfirm. */
  commitPlan: (
    planId: string,
    onProgress: (plan: EpsilonKitUninstallPlan, step: EpsilonKitUninstallStep) => void
  ) => Promise<EpsilonKitUninstallCommitPlanResult>
  /** Runs one step and returns the whole plan with that step's entries updated. */
  runStep: (
    args: EpsilonKitUninstallRunStepArgs & { planId: string }
  ) => Promise<EpsilonKitUninstallCommitPlanResult>
  finish: (
    action: EpsilonKitUninstallFinishAction,
    planId: string
  ) => Promise<EpsilonKitUninstallPlan | null>
}
