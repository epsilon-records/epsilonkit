import { EKID_MIGRATION_SSH_RELAY_SOURCE_KIND } from '../../../shared/ekid-migration/ekid-migration-source-kind'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { collectEkidMigrationSourceCatalog } from '../../persistence/migrating-ekid-catalog/source/catalog/ekid-source-catalog'
import type { Store } from '../../persistence/loading-store/store'
import { createEkidMigrationManifest } from '../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import { IDENTITY_EKID_MIGRATION_PATH_REWRITER } from '../../persistence/migrating-ekid-catalog/path-rewrite/ekid-migration-path-rewrite'
import type {
  EkidMigrationSource,
  EkidMigrationSourceCutoverPort
} from '../../managed-server/migration/cutover/ekid-migration-source'
import { assertEkidMigrationSourceUnchanged } from './ekid-migration-source-assertions'
import {
  fenceEkidMigrationSource,
  releaseEkidMigrationFence,
  resolveEkidMigrationFence
} from './ekid-migration-source-fence'
import {
  assessEkidMigrationTerminals,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from './ekid-migration-terminal-gate'
import type { SshTargetEkidClaims } from '../targets/ssh-target-ekid-claims'
import type { EkidMigrationPreflightStore } from '../targets/ssh-target-ekid-preflight'
import type { EkidMigrationPaneLeasePredicate } from './ekid-migration-bridged-panes'

type SshRelayCutoverDeps = {
  userDataPath: string
  store: EkidMigrationPreflightStore
  claims: SshTargetEkidClaims
  /** Rebuild copied stores for every check so later edits remain visible. */
  freshSource?: () => EkidMigrationPreflightStore
  signal?: AbortSignal
}

export function sshRelayMigrationCutoverPort(
  deps: SshRelayCutoverDeps
): EkidMigrationSourceCutoverPort {
  return {
    verifyFence: (cutover) =>
      assertEkidMigrationSourceUnchanged(
        { userDataPath: deps.userDataPath, store: deps.freshSource?.() ?? deps.store },
        cutover
      ),
    releaseFence: (cutover) => releaseEkidMigrationFence(deps, cutover)
  }
}

export function createSshRelayMigrationSource(
  deps: SshRelayCutoverDeps & {
    store: EkidMigrationPreflightStore &
      Pick<Store, 'getSshRemotePtyLeases' | 'markSshRemotePtyLease'>
    target: SshTarget
    /** Every relay endpoint on the host's account; without it exit can never be proven. */
    censusHost?: CensusHostRelayTerminals | null
    isBridgedPaneLease?: EkidMigrationPaneLeasePredicate
  }
): EkidMigrationSource {
  const { userDataPath, store, target } = deps
  return {
    ...sshRelayMigrationCutoverPort(deps),
    kind: EKID_MIGRATION_SSH_RELAY_SOURCE_KIND,
    journalKey: target.id,
    collectCatalog: () => collectEkidMigrationSourceCatalog(store, target),
    exportManifest: (options = {}) =>
      createEkidMigrationManifest(store, target, {
        ...options,
        rewrite: IDENTITY_EKID_MIGRATION_PATH_REWRITER
      }),
    assessTerminals: () => assessEkidMigrationTerminals(store, target.id, deps.censusHost),
    retireProvenExitedTerminals: (proof) => retireProvenExitedLeases(store, target.id, proof),
    resolveFence: () => resolveEkidMigrationFence(userDataPath, target),
    acquireFence: (args) =>
      fenceEkidMigrationSource({
        userDataPath,
        store,
        claims: deps.claims,
        targetId: target.id,
        isBridgedPaneLease: deps.isBridgedPaneLease,
        ...args
      })
  }
}
