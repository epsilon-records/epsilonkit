// An ekid's browser engine is an EpsilonKit app it starts without pairing; ekid is the caller on its socket.
let launchedAsBrowserEngineSidecar = false

export function markBrowserEngineSidecarLaunch(): void {
  launchedAsBrowserEngineSidecar = true
}

/** True in an ekid's browser engine, whose runtime calls come from that ekid, not from agents. */
export function isBrowserEngineSidecarLaunch(): boolean {
  return launchedAsBrowserEngineSidecar
}
