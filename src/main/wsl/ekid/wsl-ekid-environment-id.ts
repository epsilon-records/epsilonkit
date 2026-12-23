import { wslDistroHolderKey } from '../discovery/wsl-distro-holder-record'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'

const WSL_EKID_ENVIRONMENT_ID_PREFIX = 'wsl:'

/** Every registered WSL host's environment id. */
export function defaultWslEkidEnvironmentId(distro: string): string {
  return `${WSL_EKID_ENVIRONMENT_ID_PREFIX}${wslDistroHolderKey(distro)}`
}

/** Synchronous, for callers that only hold an environment id. */
export function isWslEkidEnvironmentId(environmentId: string): boolean {
  return environmentId.startsWith(WSL_EKID_ENVIRONMENT_ID_PREFIX)
}

/** The deploy target for a distro; an explicit environment id or label wins. */
export function wslEkidHostTarget(
  distro: string,
  options: { environmentId?: string; label?: string }
): WslEkidHostTarget {
  return {
    kind: 'wsl',
    id: options.environmentId ?? defaultWslEkidEnvironmentId(distro),
    distro,
    label: options.label ?? distro
  }
}
