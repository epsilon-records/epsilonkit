// Plain-Node runtime entrypoint loaded by `eki serve --supervise` update helpers after electron-vite replaces out/main.
export { evaluateEkidActivation } from './activation/ekid-activation-gate'
export {
  resolveEkidActivationReadinessTimeout,
  withEkidActivationLock
} from './activation/ekid-activation-lock'
export {
  EKID_ACTIVATION_FILENAME,
  withActivatedVersion
} from './activation/ekid-activation-record'
export { EKID_ACTIVATION_TRANSACTION_DIRNAME } from './activation/ekid-activation-transaction'
export { captureEkidActivationSnapshot } from './activation/ekid-activation-snapshot-capture'
export {
  readEkidCandidateProcess,
  ekidCandidateWasLastOwner,
  stopRecordedEkidCandidate
} from './activation/ekid-foreground-candidate-process'
export { putTransactionIncumbentBack } from './activation/ekid-transaction-incumbent'
export {
  readEkidActivationRecord,
  readEkidActivationRecordStrict,
  writeEkidActivationRecord
} from './activation/ekid-activation-record-store'
export { recoverInterruptedEkidActivation } from './activation/ekid-activation-recovery'
export { writeEkidActivationTransaction } from './activation/ekid-activation-transaction-store'
export {
  createEkidActivationTransaction,
  withEkidActivationCandidateProcess,
  withEkidActivationCandidateReady,
  withEkidActivationIncumbentStopped,
  withEkidActivationSnapshot
} from './activation/ekid-activation-transaction-transitions'
export {
  initEkidHeldFenceTokenFile,
  EKID_HELD_FENCE_TOKENS_FILE_NAME
} from './activation/ekid-held-fence-tokens'
export { ekidSnapshotPath, recoverEkidIncumbent } from './activation/ekid-incumbent-recovery'
export { EKID_SHUTDOWN_DEADLINE_MS } from '../ekid/host-lifecycle/managed-stop/ekid-stop-deadlines'
export { resolveEkidSlotIdentity } from './activation/ekid-recovery-slot'
export { rollBackUnchangedEkidActivation } from './activation/ekid-unchanged-state-rollback'
export { ekidSnapshotsRoot } from './host-state/ekid-snapshot-room'
export { execEkidStateMutationOr } from './host-state/ekid-state-mutation-exec'
export {
  captureEkidStateSnapshotCommand,
  ekidSnapshotDirName,
  parseEkidSnapshotCapture
} from './host-state/ekid-state-snapshot'
export { ekidSnapshotFailureReason } from './host-state/ekid-state-snapshot-space'
export { createLocalEkidHostTransport } from './install/ekid-local-host-transport'
export { readRemoteEkidBuildHash } from './install/ekid-remote-build-hash'
export { gcOldEkidVersions } from './install/ekid-remote-gc'
export { ekidRemoteBaseDir } from './install/ekid-remote-windows-node'
export { acquireProfileStateMaintenance } from '../persistence/profile-state/access/profile-state-access'
export { EKID_INSTALL_MODEL, remoteInstallVersionDirRegex } from './install/remote-install-model'
export { gcRemoteNodeRuntimeStore } from './install/remote-node-runtime-store-gc'
export {
  computeRemoteInstallDir,
  isRemoteInstallComplete
} from './install/remote-versioned-install'
export { getRemoteHostPlatform } from '../ssh/remote-host/ssh-remote-platform'
