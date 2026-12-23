import { hasModernAutomationLaunchSetup } from '../../../../shared/automations/launch/automation-launch-setup'
import { automationCanonicalLaunchSetup } from '../../../../shared/automations/launch/automation-canonical-launch-setup'
import { AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY } from '../../../../shared/automations/automation-runtime-capabilities'
import {
  parseEkidMigrationCatalogAbortResult,
  parseEkidMigrationCatalogState
} from '../../../../shared/ekid-migration/ekid-migration-catalog-state'

import type {
  EkidMigrationCatalogAbortResult,
  EkidMigrationCatalogState,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'

import {
  findUnsupportedMigrationBlobKind,
  ekidMigrationBlobKindUnsupportedBlocker
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'

import type { EkidMigrationBlobDescriptor } from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import { ekidMigrationManifestBlobs } from '../../../../shared/ekid-migration/ekid-migration-automation-run-history'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { assertEkidMigrationRequestFits } from './ekid-migration-request-budget'
import { hasExtraAgentArgs } from '../../../../shared/agent-launch/startup/automation-extra-agent-args'
import { requiredEkidMigrationSourceCapability } from '../../../../shared/ekid-migration/ekid-migration-source-kind'
import type { CatalogRequestOptions } from './ekid-migration-request'
import { sendSupportedMigrationRequest } from './ekid-migration-request'

type EkidCatalogMigrationOperation = 'abort' | 'commit' | 'stage' | 'state'

const METHOD_BY_OPERATION: Record<EkidCatalogMigrationOperation, string> = {
  abort: 'ekid.migration.abortCatalog',
  commit: 'ekid.migration.commitCatalog',
  stage: 'ekid.migration.stageCatalog',
  state: 'ekid.migration.catalogState'
}

export function stageRemoteEkidMigrationCatalog(
  pairingCode: string,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'stage', manifest, options)
}

/** Expected blobs make the destination refuse incomplete commits. */
export async function commitRemoteEkidMigrationCatalog(
  pairingCode: string,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions & {
    expectedBlobs?: readonly EkidMigrationBlobDescriptor[]
  } = {}
): Promise<EkidMigrationCatalogState> {
  const result = await request(pairingCode, 'commit', manifest, options, options.expectedBlobs)
  return parseEkidMigrationCatalogState(result, manifest)
}

export function readRemoteEkidMigrationCatalogState(
  pairingCode: string,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'state', manifest, options)
}

export async function abortRemoteEkidMigrationCatalog(
  pairingCode: string,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationCatalogAbortResult> {
  const result = await request(pairingCode, 'abort', manifest, options)
  const parsed = parseEkidMigrationCatalogAbortResult(result, manifest)
  // Older already-absent replies prove no durability, unlike real aborts.
  if (parsed.state === 'absent' && !parsed.aborted && parsed.durableAbsent !== true) {
    throw new Error('ekid_migration_abort_durability_unverifiable:destination_update_required')
  }
  return parsed
}

async function requestCatalogState(
  pairingCode: string,
  operation: Exclude<EkidCatalogMigrationOperation, 'abort'>,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions
): Promise<EkidMigrationCatalogState> {
  const result = await request(pairingCode, operation, manifest, options)
  return parseEkidMigrationCatalogState(result, manifest)
}

async function request(
  pairingCode: string,
  operation: EkidCatalogMigrationOperation,
  manifest: EkidMigrationManifest,
  options: CatalogRequestOptions,
  expectedBlobs: readonly EkidMigrationBlobDescriptor[] = []
): Promise<unknown> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('ekid_migration_pairing_code_invalid')
  }
  // Preserve exact { manifest } wire shape for blob-free and SSH moves.
  const params = expectedBlobs.length > 0 ? { manifest, expectedBlobs } : { manifest }
  // Validation-size limits can exceed sealed-frame capacity; reject before the host closes the socket.
  assertEkidMigrationRequestFits(params)
  const imports = operation === 'stage' || operation === 'commit'
  const carriesExtraAgentArgs =
    imports &&
    (manifest.payload.dormantState?.automations ?? []).some((automation) =>
      hasExtraAgentArgs(automation.extraAgentArgs)
    )
  // An older host would drop the blob a manifest names and import without its rows.
  const requiredBlobs = imports
    ? [...expectedBlobs, ...ekidMigrationManifestBlobs(manifest)]
    : expectedBlobs
  const response = await sendSupportedMigrationRequest(
    pairing,
    METHOD_BY_OPERATION[operation],
    params,
    options,
    carriesExtraAgentArgs,
    // Recheck source capabilities on every operation; older hosts may misparse non-SSH sources.
    requiredEkidMigrationSourceCapability(manifest.source),
    // Hosts without blob capability would strip expectedBlobs and commit unchecked.
    (capabilities) => {
      if (
        imports &&
        (manifest.payload.dormantState?.automations ?? []).some((automation) =>
          hasModernAutomationLaunchSetup(automationCanonicalLaunchSetup(automation))
        ) &&
        !capabilities.includes(AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY)
      ) {
        throw new Error(
          'Update EpsilonKit on the destination host to keep automation agent launch settings.'
        )
      }
      const unsupported = findUnsupportedMigrationBlobKind(requiredBlobs, capabilities)
      if (unsupported) {
        throw new Error(ekidMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`ekid_migration_${operation}_failed:${response.error.message}`)
  }
  return response.result
}
