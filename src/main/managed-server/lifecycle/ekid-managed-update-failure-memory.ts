// Remember failures only for this session so restarting retries once.
export type EkidUpdateFailureHost = { kind: 'ssh' | 'wsl'; id: string }

export type EkidUpdateFailure = { code: string; reason: string }

const failedThisLaunch = new Map<string, EkidUpdateFailure>()

function key(host: EkidUpdateFailureHost): string {
  return `${host.kind}:${host.id}`
}

export function recordEkidUpdateFailedThisLaunch(
  host: EkidUpdateFailureHost,
  failure: EkidUpdateFailure
): void {
  failedThisLaunch.set(key(host), failure)
}

export function ekidUpdateFailureThisLaunch(
  host: EkidUpdateFailureHost
): EkidUpdateFailure | null {
  return failedThisLaunch.get(key(host)) ?? null
}

export function ekidUpdateFailedThisLaunch(host: EkidUpdateFailureHost): boolean {
  return failedThisLaunch.has(key(host))
}

export function clearEkidUpdateFailedThisLaunch(host: EkidUpdateFailureHost): void {
  failedThisLaunch.delete(key(host))
}
