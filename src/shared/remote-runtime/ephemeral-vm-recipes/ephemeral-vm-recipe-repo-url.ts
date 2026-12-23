import { stripCredentialsFromMessage } from '../../git/remotes/git-remote-error'
import type { EpsilonKitVmRecipe } from '../../workspace-setup/epsilonkit-yaml-hook-types'

export function getProvisionedRootRecipeRepoUrl(
  checkoutMode: EpsilonKitVmRecipe['checkoutMode'],
  remoteUrl: string | undefined
): string | undefined {
  if (checkoutMode !== 'provisioned-root' || !remoteUrl) {
    return undefined
  }
  return stripCredentialsFromMessage(remoteUrl)
}
