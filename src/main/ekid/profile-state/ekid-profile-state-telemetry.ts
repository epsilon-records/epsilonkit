import type { EkidProfileStateAuthoritySelection } from '../../../shared/remote-runtime/ekid-distribution/ekid-health-types'

/** Exclude paths, profile IDs and serialized state from fleet telemetry. */
export type { EkidProfileStateAuthoritySelection }

type EkidProfileStateTelemetrySink = (line: string) => void

export function formatEkidProfileStateAuthoritySelected(
  selection: EkidProfileStateAuthoritySelection
): string {
  // Select fields explicitly so structural typing cannot leak extra runtime data.
  return `[ekid-telemetry] ${JSON.stringify({
    event: 'profile_state_authority_selected',
    backend: selection.backend,
    classification: selection.classification,
    authority_mode: selection.authority_mode,
    runtime: selection.runtime,
    migrated: selection.migrated
  })}`
}

/** Use stderr without desktop dependencies; telemetry failures must not block serving. */
export function emitEkidProfileStateAuthoritySelected(
  selection: EkidProfileStateAuthoritySelection,
  sink: EkidProfileStateTelemetrySink = (line) => console.error(line)
): void {
  try {
    sink(formatEkidProfileStateAuthoritySelected(selection))
  } catch {}
}
