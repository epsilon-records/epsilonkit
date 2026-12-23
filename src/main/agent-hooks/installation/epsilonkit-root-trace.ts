import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  knownEpsilonKitAccountRoots,
  readEpsilonKitRootTrace,
  savedEpsilonKitProfileMarkers,
  type EpsilonKitRootTrace
} from '../../../shared/agent-hook-listener/configuration/epsilonkit-root-trace-read'

let traceAtEntry: EpsilonKitRootTrace = 'unknown'

export {
  knownEpsilonKitAccountRoots,
  readEpsilonKitRootTrace,
  savedEpsilonKitProfileMarkers,
  type EpsilonKitRootTrace
}

export function captureEpsilonKitRootTraceAtEntry(
  roots: readonly string[],
  savedProfileMarkers: readonly string[]
): void {
  traceAtEntry = readEpsilonKitRootTrace(roots, savedProfileMarkers)
}

export function desktopEpsilonKitEntryTraceInput(
  desktopApp: { getPath(name: 'appData'): string; getName(): string },
  userDataPath: string,
  home: string = homedir(),
  env: NodeJS.ProcessEnv = process.env
): [roots: string[], savedProfileMarkers: string[]] {
  const appDataPath = desktopApp.getPath('appData')
  const trimmedName = desktopApp.getName().trim()
  return [
    [
      userDataPath,
      ...(trimmedName ? [join(appDataPath, trimmedName)] : []),
      ...knownEpsilonKitAccountRoots(home, env, [appDataPath])
    ],
    savedEpsilonKitProfileMarkers(userDataPath)
  ]
}

export const epsilonkitRootTraceAtEntry = (): EpsilonKitRootTrace => traceAtEntry
