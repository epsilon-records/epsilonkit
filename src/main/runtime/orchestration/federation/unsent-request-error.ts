import { OrchestrationError } from '../orchestration-error'

/** A call to a paired server that failed before its request left this EpsilonKit. */
export class UnsentRequestError extends OrchestrationError {}
