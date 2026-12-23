import { getAppEnvironment, hasAppEnvironment } from '../app-lifecycle/app-environment'

export function getEpsilonKitCliCommandNameForPlatform(platform: NodeJS.Platform): string {
  if (platform === 'linux') {
    return 'epsilonkit-ide'
  }
  if (platform === 'win32') {
    return 'epsilonkit.cmd'
  }
  return 'epsilonkit'
}

/** The GNOME-conflict `epsilonkit-ide` rename is desktop-only: SSH relays and headless EpsilonKit servers put plain `eki` on PATH. */
export function skipsLinuxEpsilonKitCliRename(isRemote: boolean | undefined): boolean {
  if (isRemote) {
    return true
  }
  // Only a headless server publishes its own launcher; Windows ones (WSL launches) keep the rename.
  const launcher = hasAppEnvironment() ? getAppEnvironment().getCliLauncherPath?.() : null
  return launcher?.endsWith('/epsilonkit') ?? false
}
