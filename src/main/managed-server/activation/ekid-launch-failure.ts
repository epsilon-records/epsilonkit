import { EkidWindowsLaunchFailedError } from '../install/ekid-remote-launch-windows'
import { EkidLaunchReadinessError } from './ekid-active-readiness'

/** A launch that ended a run: it never became ready, or the host reported it could not start. */
export function isEkidLaunchFailure(error: unknown): error is Error {
  return (
    error instanceof EkidLaunchReadinessError || error instanceof EkidWindowsLaunchFailedError
  )
}

/** Only a readiness failure had a running ekid, whose death the next ekid will report. */
export function ekidLaunchFailureRanProcess(error: Error): boolean {
  return error instanceof EkidLaunchReadinessError
}
