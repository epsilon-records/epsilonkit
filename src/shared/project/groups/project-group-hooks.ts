import type {
  EpsilonKitHooks,
  RepoHookSettings,
  SetupRunPolicy
} from '../../workspace-setup/epsilonkit-yaml-hook-types'
import type { SetupConfig } from '../../workspace-setup/hooks/epsilonkit-hook-setup-config'
export type GroupHookCheckResult = {
  status?: 'ok' | 'error'
  hasHooks: boolean
  hooks: EpsilonKitHooks | null
  mayNeedUpdate: boolean
  unavailable?: 'wsl-distro-stopped' | 'wsl-distro-unverifiable'
  hookSettings?: RepoHookSettings
  setupRunPolicy: SetupRunPolicy
  setupConfig: SetupConfig | null
}
