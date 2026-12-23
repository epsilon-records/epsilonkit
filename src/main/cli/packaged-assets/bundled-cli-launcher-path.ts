import { join } from 'node:path'

// Why `epsilonkit-ide` on Linux: GNOME EpsilonKit ships /usr/bin/eki, so the CLI never claims that name.
export const LINUX_CLI_COMMAND_NAME = 'epsilonkit-ide'

// Keep path-only callers independent of cli-installer's Electron dependency.
export function getBundledLauncherPath(
  platform: NodeJS.Platform,
  resourcesPath: string
): string | null {
  if (platform === 'darwin') {
    return join(resourcesPath, 'bin', 'epsilonkit')
  }
  if (platform === 'linux') {
    return join(resourcesPath, 'bin', LINUX_CLI_COMMAND_NAME)
  }
  if (platform === 'win32') {
    return join(resourcesPath, 'bin', 'epsilonkit.exe')
  }
  return null
}
