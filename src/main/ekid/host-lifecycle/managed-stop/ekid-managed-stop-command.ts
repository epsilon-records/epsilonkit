// Exit 0 means JSON was printed; read its outcome. Exit 64 is invalid input, 1 is failure without exit proof.
import {
  EKID_CANCEL_MANAGED_STOP_FLAG,
  EKID_COMPLETE_MANAGED_STOP_FLAG,
  EKID_MANAGED_STOP_REQUEST_FILE_FLAG,
  EkidManagedStopRequestSchema,
  type EkidManagedStopCancellation,
  type EkidManagedStopCompletion,
  type EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { cancelEkidManagedStop } from './ekid-managed-stop-cancellation'
import { readEkidCompletedStopReceipt } from './ekid-completed-stop-receipt'
import { readEkidManagedStopRequest } from './ekid-managed-stop-request'
import { ZodError } from 'zod'
import {
  completeEkidManagedStop,
  type EkidManagedStopCompletionOptions
} from './ekid-managed-stop-completion'

export async function runEkidManagedStopCommand(
  argv: readonly string[],
  options: EkidManagedStopCompletionOptions = {}
): Promise<EkidManagedStopCompletion> {
  const request = parseRequestArgument(argv, EKID_COMPLETE_MANAGED_STOP_FLAG)
  const verdict = await completeEkidManagedStop(request, options)
  const retirement =
    verdict === 'exited' && request.retireIdleDaemon
      ? readEkidCompletedStopReceipt(request)?.retirement
      : undefined
  const completion: EkidManagedStopCompletion = {
    ...request,
    kind: 'ekid_managed_stop_completion',
    verdict,
    receiptPersisted: verdict === 'exited',
    ...(retirement ? { retirement } : {})
  }
  process.stdout.write(`${JSON.stringify(completion)}\n`)
  return completion
}

export function runEkidManagedStopCancelCommand(
  argv: readonly string[]
): EkidManagedStopCancellation {
  const request = parseRequestArgument(argv, EKID_CANCEL_MANAGED_STOP_FLAG)
  const cancellation: EkidManagedStopCancellation = {
    ...request,
    kind: 'ekid_managed_stop_cancellation',
    outcome: cancelEkidManagedStop(request)
  }
  process.stdout.write(`${JSON.stringify(cancellation)}\n`)
  return cancellation
}

function parseRequestArgument(argv: readonly string[], flag: string): EkidManagedStopRequest {
  if (argv[0] !== flag) {
    throw new Error('ekid_managed_stop_invalid_arguments')
  }
  if (argv[1] === EKID_MANAGED_STOP_REQUEST_FILE_FLAG) {
    if (argv.length !== 3 || !argv[2]) {
      throw new Error('ekid_managed_stop_invalid_arguments')
    }
    return readEkidManagedStopRequest(argv[2])
  }
  if (argv.length !== 2 || !argv[1]) {
    throw new Error('ekid_managed_stop_invalid_arguments')
  }
  return EkidManagedStopRequestSchema.parse(JSON.parse(argv[1]))
}

export const EKID_MANAGED_STOP_EXIT_VERDICT = 0
export const EKID_MANAGED_STOP_EXIT_FAILED = 1
export const EKID_MANAGED_STOP_EXIT_USAGE = 64

export async function runEkidManagedStopCommandAndExit(argv: readonly string[]): Promise<void> {
  let code = EKID_MANAGED_STOP_EXIT_VERDICT
  try {
    if (argv[0] === EKID_CANCEL_MANAGED_STOP_FLAG) {
      runEkidManagedStopCancelCommand(argv)
    } else {
      await runEkidManagedStopCommand(argv)
    }
  } catch (error) {
    console.error('ekid: managed stop failed:', error)
    code =
      error instanceof ZodError ||
      error instanceof SyntaxError ||
      (error instanceof Error && error.message === 'ekid_managed_stop_invalid_arguments')
        ? EKID_MANAGED_STOP_EXIT_USAGE
        : EKID_MANAGED_STOP_EXIT_FAILED
  }
  // Drain stdout before exit: callers read the result to EOF.
  process.stdout.write('', () => process.exit(code))
}
