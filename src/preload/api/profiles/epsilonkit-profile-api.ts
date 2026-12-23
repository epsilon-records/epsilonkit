import type {
  AccountDeletionPreviewResult,
  AccountDeletionStartArgs,
  AccountDeletionStartResult
} from '../../../shared/epsilonkit-profiles/account-deletion'
import type {
  EpsilonKitCloudSignInProgress,
  ConnectCurrentEpsilonKitProfileResult,
  CreateCloudLinkedEpsilonKitProfileArgs,
  CreateCloudLinkedEpsilonKitProfileResult,
  CreateLocalEpsilonKitProfileArgs,
  CreateLocalEpsilonKitProfileResult,
  FindEpsilonKitProfileProjectsByPathArgs,
  FindEpsilonKitProfileProjectsByPathResult,
  EpsilonKitProfileAuthStatus,
  EpsilonKitProfileListResult,
  RefreshCurrentEpsilonKitProfileAuthResult,
  SelectEpsilonKitProfileOrgArgs,
  SelectEpsilonKitProfileOrgResult,
  SignOutCurrentEpsilonKitProfileResult,
  SwitchEpsilonKitProfileArgs,
  SwitchEpsilonKitProfileResult,
  TransferEpsilonKitProfileProjectArgs,
  TransferEpsilonKitProfileProjectResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import type {
  EpsilonKitCloudConsoleOpenArgs,
  EpsilonKitCloudConsoleOpenResult
} from '../../../shared/epsilonkit-cloud-console'

export type EpsilonKitProfileApi = {
  /** True when main detected an OS managed policy at birth, before async authStatus resolves. */
  initialManagedDevice?: boolean
  list: () => Promise<EpsilonKitProfileListResult>
  authStatus: () => Promise<EpsilonKitProfileAuthStatus>
  /** Fires when main changed the stored auth status on its own (e.g. a revoked session). */
  onAuthStatusChanged: (callback: () => void) => () => void
  createLocal: (
    args?: CreateLocalEpsilonKitProfileArgs
  ) => Promise<CreateLocalEpsilonKitProfileResult>
  createCloudLinked: (
    args?: CreateCloudLinkedEpsilonKitProfileArgs
  ) => Promise<CreateCloudLinkedEpsilonKitProfileResult>
  switchProfile: (args: SwitchEpsilonKitProfileArgs) => Promise<SwitchEpsilonKitProfileResult>
  transferProject: (
    args: TransferEpsilonKitProfileProjectArgs
  ) => Promise<TransferEpsilonKitProfileProjectResult>
  findProjectProfiles: (
    args: FindEpsilonKitProfileProjectsByPathArgs
  ) => Promise<FindEpsilonKitProfileProjectsByPathResult>
  connectCurrent: () => Promise<ConnectCurrentEpsilonKitProfileResult>
  signInProgress: () => Promise<EpsilonKitCloudSignInProgress | null>
  onSignInProgressChanged: (
    callback: (progress: EpsilonKitCloudSignInProgress | null) => void
  ) => () => void
  cancelSignIn: () => Promise<void>
  refreshAuth: () => Promise<RefreshCurrentEpsilonKitProfileAuthResult>
  signOutCurrent: () => Promise<SignOutCurrentEpsilonKitProfileResult>
  selectOrg: (args: SelectEpsilonKitProfileOrgArgs) => Promise<SelectEpsilonKitProfileOrgResult>
  /** Opens a web console page in the system browser, signed in when auth issues a ticket. */
  openCloudConsole: (
    args: EpsilonKitCloudConsoleOpenArgs
  ) => Promise<EpsilonKitCloudConsoleOpenResult>
  accountDeletionPreview: () => Promise<AccountDeletionPreviewResult>
  accountDeletionStart: (args: AccountDeletionStartArgs) => Promise<AccountDeletionStartResult>
}
