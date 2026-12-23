import { ipcRenderer } from 'electron'
import type {
  EpsilonKitUninstallCommitPlanResult,
  EpsilonKitUninstallFinishAction,
  EpsilonKitUninstallPlan,
  EpsilonKitUninstallRunStepArgs,
  EpsilonKitUninstallStep
} from '../../../shared/uninstall/epsilonkit-uninstall-types'
import type { PreloadApi } from '../../api-types'

export const epsilonkitUninstallApi = {
  getPlan: (): Promise<EpsilonKitUninstallPlan> =>
    ipcRenderer.invoke('epsilonkitUninstall:getPlan'),
  commitPlan: async (planId, onProgress): Promise<EpsilonKitUninstallCommitPlanResult> => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      plan: EpsilonKitUninstallPlan,
      step: EpsilonKitUninstallStep
    ): void => {
      if (plan.planId === planId) {
        onProgress(plan, step)
      }
    }
    ipcRenderer.on('epsilonkitUninstall:progress', listener)
    try {
      return await ipcRenderer.invoke('epsilonkitUninstall:commitPlan', planId)
    } finally {
      ipcRenderer.removeListener('epsilonkitUninstall:progress', listener)
    }
  },
  runStep: (
    args: EpsilonKitUninstallRunStepArgs & { planId: string }
  ): Promise<EpsilonKitUninstallCommitPlanResult> =>
    ipcRenderer.invoke('epsilonkitUninstall:runStep', args),
  finish: (
    action: EpsilonKitUninstallFinishAction,
    planId: string
  ): Promise<EpsilonKitUninstallPlan | null> =>
    ipcRenderer.invoke('epsilonkitUninstall:finish', action, planId)
} satisfies PreloadApi['epsilonkitUninstall']
