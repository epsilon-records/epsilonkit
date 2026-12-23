import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'

export function resolveProviderExecPath(platform: NodeJS.Platform = process.platform): string {
  const app = getAppEnvironment()
  if (!app.isPackaged()) {
    return join(
      app.getAppPath(),
      'native/provider-exec/.build',
      `${platform}-${process.arch}`,
      'epsilonkit-provider-exec'
    )
  }
  if (process.resourcesPath) {
    return platform === 'darwin'
      ? join(process.resourcesPath, '..', 'MacOS', 'epsilonkit-provider-exec')
      : packagedLinuxProviderExecPath()
  }
  return join(app.getAppPath(), 'bin', 'epsilonkit-provider-exec')
}

/** Needs no AppEnvironment, so it also works during preflight in a packaged Linux build. */
export function packagedLinuxProviderExecPath(): string {
  return join(process.resourcesPath, 'bin', 'epsilonkit-provider-exec')
}
