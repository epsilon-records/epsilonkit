/** Startup phase timing for the real-distro lane; inert unless its launch env sets the variable. */
export const EKID_STARTUP_TIMING_ENV = 'ORCA_E2E_ORCAD_STARTUP_TIMING'

export const EKID_STARTUP_TIMING_PREFIX = '[ekid] startup timing '

/** Each phase's start and end, in ms since this process started. */
type EkidStartupPhase = [name: string, startMs: number, endMs: number]

export function createEkidStartupTiming(
  env: NodeJS.ProcessEnv = process.env,
  now: () => number = () => performance.now(),
  write: (line: string) => void = (line) => console.error(line),
  onPhaseStart?: (name: string) => void
) {
  const enabled = env[EKID_STARTUP_TIMING_ENV] === '1'
  const phases: EkidStartupPhase[] = []
  return {
    async time<T>(name: string, run: () => Promise<T>): Promise<T> {
      onPhaseStart?.(name)
      if (!enabled) {
        return run()
      }
      const startMs = now()
      try {
        return await run()
      } finally {
        phases.push([name, Math.round(startMs), Math.round(now())])
      }
    },
    /** One stderr line, so it lands in the slot log and never in the readiness stdout. */
    report(): void {
      if (enabled) {
        write(
          `${EKID_STARTUP_TIMING_PREFIX}${JSON.stringify({ readyMs: Math.round(now()), phases })}`
        )
      }
    }
  }
}

export function createEkidStartupTimingForHost(onPhaseStart?: (name: string) => void) {
  return createEkidStartupTiming(undefined, undefined, undefined, onPhaseStart)
}
