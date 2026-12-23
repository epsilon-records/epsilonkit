// This app's `eki` CLI by absolute path, as its own terminals get it (eki-cli-child-path.ts), for
// the MCP config entries that run it. Resolved once per data folder: a run's launcher doesn't move.
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { prependEpsilonKitCliDirToChildPath } from './eki-cli-child-path'

const resolved = new Map<string, string | null>()

export function thisAppEpsilonKitCliLauncher(userDataPath: string): string | null {
  if (!resolved.has(userDataPath)) {
    resolved.set(
      userDataPath,
      prependEpsilonKitCliDirToChildPath(
        {},
        {
          isPackaged: getAppEnvironment().isPackaged(),
          userDataPath,
          resourcesPath: process.resourcesPath ?? null
        }
      )
    )
  }
  return resolved.get(userDataPath) ?? null
}
