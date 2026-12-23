import type { EpsilonKitRuntimeService } from '../../epsilonkit-runtime'

export type FederationRuntime = Pick<
  EpsilonKitRuntimeService,
  | 'syncOrchestrationFederatedDispatch'
  | 'getOrchestrationDb'
  | 'resolveOrchestrationWorkerServer'
  | 'callOrchestrationWorkerServer'
  | 'notifyMessageArrived'
  | 'reconcileLegacyWorkerTerminals'
>
