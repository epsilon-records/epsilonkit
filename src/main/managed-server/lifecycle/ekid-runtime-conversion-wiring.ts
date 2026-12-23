import { encodePairingOffer } from '../../../shared/remote-runtime/pairing/pairing'
import {
  getPreferredPairingOffer,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { disconnectRegisteredSshTarget } from '../../ipc/ssh/ssh-session-teardown'
import type { EkidMigrationDestinationCatalog } from '../migration/cutover/ekid-migration-cutover-coordinator'
import {
  abortRemoteEkidMigrationCatalog,
  commitRemoteEkidMigrationCatalog,
  readRemoteEkidMigrationCatalogState,
  stageRemoteEkidMigrationCatalog
} from '../migration/catalog/ekid-migration-catalog-client'
import {
  listRemoteEkidRepositories,
  type EkidServerRepository
} from '../migration/linking/ekid-server-repositories'
import {
  stageRemoteEkidMigrationBlobChunk,
  stageRemoteEkidMigrationSnapshotChunk
} from '../migration/transfers/ekid-migration-chunk-client'
import { readRemoteEkidMigrationCapabilities } from '../migration/catalog/ekid-migration-capabilities-client'
import { abortRemoteEkidMigrationCatalogByReference } from '../migration/catalog/ekid-migration-catalog-reference-client'
import {
  enableRemoteEkidAutomation,
  type EnableServerAutomation
} from '../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-moved-automations'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'
import type { EkidManagedConversionArgs } from './ekid-runtime-conversion'

import {
  listRemoteEkidFolderCatalog,
  type EkidServerFolderCatalog
} from '../migration/linking/ekid-server-folder-workspaces'

export function ekidMigrationDestinationFor(
  environment: KnownRuntimeEnvironment
): EkidMigrationDestinationCatalog {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return {
    readState: (manifest) => readRemoteEkidMigrationCatalogState(pairingCode, manifest, options),
    stage: (manifest) => stageRemoteEkidMigrationCatalog(pairingCode, manifest, options),
    commit: (manifest) => commitRemoteEkidMigrationCatalog(pairingCode, manifest, options),
    abort: (manifest) => abortRemoteEkidMigrationCatalog(pairingCode, manifest, options),
    abortByReference: (manifest) =>
      abortRemoteEkidMigrationCatalogByReference(pairingCode, manifest, options),
    stageChunk: (request) => stageRemoteEkidMigrationSnapshotChunk(pairingCode, request, options),
    readCapabilities: () => readRemoteEkidMigrationCapabilities(pairingCode, options),
    stageBlobChunk: (request) => stageRemoteEkidMigrationBlobChunk(pairingCode, request, options)
  }
}

export function ekidServerRepositoriesFor(
  environment: KnownRuntimeEnvironment
): Promise<EkidServerRepository[]> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteEkidRepositories(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function ekidServerFolderCatalogFor(
  environment: KnownRuntimeEnvironment
): Promise<EkidServerFolderCatalog> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteEkidFolderCatalog(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function ekidServerAutomationEnablerFor(
  environment: KnownRuntimeEnvironment
): EnableServerAutomation {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return (automation) => enableRemoteEkidAutomation(pairingCode, automation, options)
}

export function conversionCollaborators(): Pick<
  EkidManagedConversionArgs,
  | 'destinationFor'
  | 'serverRepositoriesFor'
  | 'serverFolderCatalogFor'
  | 'serverAutomationEnablerFor'
  | 'censusHost'
  | 'isBridgedPaneLease'
  | 'releaseDirectSession'
> {
  return {
    destinationFor: ekidMigrationDestinationFor,
    serverRepositoriesFor: ekidServerRepositoriesFor,
    serverFolderCatalogFor: ekidServerFolderCatalogFor,
    serverAutomationEnablerFor: ekidServerAutomationEnablerFor,
    censusHost: (target) => censusHostRelayTerminalsFor(target)(),
    isBridgedPaneLease: isBridgeableLease,
    releaseDirectSession: disconnectRegisteredSshTarget
  }
}
