import { EkidBindAddressError } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-bind-address'
import { EkidBundledRuntimeError } from '../runtime-launch/ekid-bundled-runtime'
import { EkidInstanceLockError } from '../instance-lock/ekid-data-root-privacy'
import { ProfileStateAccessError } from '../../persistence/profile-state/access/profile-state-access-error'
import { EKID_EXIT_CONFIGURATION } from './ekid-configuration-exit'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../../shared/app-lifecycle/launch/single-instance-exit-code'
import { EKID_EXIT_TERMINALS_NOT_DURABLE } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { EkidTerminalsNotDurableError } from './ekid-serve-supervision'

export const EKID_EXIT_FAILED = 1

export function resolveEkidExitCode(error: unknown): number {
  // Supervisors wait for an existing holder instead of abandoning the host.
  if (
    error instanceof EkidInstanceLockError &&
    error.code === 'ekid_instance_lock_holder_unverifiable'
  ) {
    return SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
  }
  if (error instanceof EkidTerminalsNotDurableError) {
    return EKID_EXIT_TERMINALS_NOT_DURABLE
  }
  return error instanceof EkidInstanceLockError ||
    error instanceof EkidBindAddressError ||
    error instanceof EkidBundledRuntimeError ||
    error instanceof ProfileStateAccessError
    ? EKID_EXIT_CONFIGURATION
    : EKID_EXIT_FAILED
}
