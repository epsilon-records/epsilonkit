import type { EkidManagedRefusal } from './ekid-managed-runtime'
import type { EkidDaemonRetirementVerdict } from './ekid-stop-request'

export type EkidDecommissionResult =
  | {
      outcome: 'decommissioned'
      version: string
      /** The daemon's fate: `retired`, or kept with its terminals (`live`/`unverifiable`). */
      retirement: EkidDaemonRetirementVerdict
    }
  | EkidManagedRefusal
