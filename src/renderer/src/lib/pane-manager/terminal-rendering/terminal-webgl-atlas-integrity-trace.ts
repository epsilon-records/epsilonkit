import type { AtlasCheckTrigger } from './terminal-webgl-atlas-integrity'

export type AtlasCheckTraceStage =
  | { stage: 'enter'; trigger: AtlasCheckTrigger }
  | { stage: 'admit' | 'deny'; trigger: AtlasCheckTrigger }
  | { stage: 'owner'; trigger: AtlasCheckTrigger; pane: number | null }
  | { stage: 'read'; x: number; y: number; result: string }
  | { stage: 'action'; trigger: AtlasCheckTrigger; outcome: string; reads: number; page?: number }

declare global {
  var __epsilonkitAtlasIntegrityTrace: ((entry: AtlasCheckTraceStage) => void) | undefined
}

/** Session-only observation hook (unset in normal use); content-free stages. */
export function trace(entry: AtlasCheckTraceStage): void {
  const hook = globalThis.__epsilonkitAtlasIntegrityTrace
  if (typeof hook === 'function') {
    try {
      hook(entry)
    } catch {
      // Observation only.
    }
  }
}
