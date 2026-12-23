/** Legacy SSH omits source.kind to preserve signed bytes/digests. Other kinds must set kind and omit sshTargetId:
 * older destinations strip unknown fields, then fail parsing instead of importing a non-SSH source as SSH. */
import type {
  EkidMigrationLocalWslManifestSource,
  EkidMigrationManifestSource,
  EkidMigrationSshManifestSource
} from './ekid-migration-manifest'
import { EKID_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY } from '../remote-runtime/protocol/ekid-runtime-capabilities'

export const EKID_MIGRATION_SSH_RELAY_SOURCE_KIND = 'ssh-relay' as const

/** Non-SSH kinds and the destination capability that proves a destination parses each one. */
export const EKID_MIGRATION_SOURCE_KIND_CAPABILITIES = {
  'local-wsl': EKID_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY
} as const

export type EkidMigrationNonSshSourceKind = keyof typeof EKID_MIGRATION_SOURCE_KIND_CAPABILITIES
export type EkidMigrationSourceKind =
  | typeof EKID_MIGRATION_SSH_RELAY_SOURCE_KIND
  | EkidMigrationNonSshSourceKind

export const EKID_MIGRATION_SOURCE_KIND_UNKNOWN = 'ekid_migration_source_kind_unknown'

/** A manifest source as it travels: this build may not know every field a newer peer signed. */
export type EkidMigrationWireSource = Readonly<Record<string, unknown>>

export function ekidMigrationManifestSourceKind(
  source: EkidMigrationWireSource
): EkidMigrationSourceKind {
  if (source.kind === undefined) {
    return EKID_MIGRATION_SSH_RELAY_SOURCE_KIND
  }
  // An explicit 'ssh-relay' is refused too: SSH has exactly one encoding, so one digest.
  if (isNonSshSourceKind(source.kind)) {
    return source.kind
  }
  throw new Error(EKID_MIGRATION_SOURCE_KIND_UNKNOWN)
}

function isNonSshSourceKind(kind: unknown): kind is EkidMigrationNonSshSourceKind {
  return typeof kind === 'string' && Object.hasOwn(EKID_MIGRATION_SOURCE_KIND_CAPABILITIES, kind)
}

/** The capability a destination must advertise before it may see this source; null for SSH. */
export function requiredEkidMigrationSourceCapability(
  source: EkidMigrationWireSource
): string | null {
  const kind = ekidMigrationManifestSourceKind(source)
  return kind === EKID_MIGRATION_SSH_RELAY_SOURCE_KIND
    ? null
    : EKID_MIGRATION_SOURCE_KIND_CAPABILITIES[kind]
}

export function isEkidMigrationLocalWslSource(
  source: EkidMigrationManifestSource
): source is EkidMigrationLocalWslManifestSource {
  return 'kind' in source && source.kind === 'local-wsl'
}

/** For the SSH conversion's own steps: a WSL manifest reaching them is a bug, never a fallback. */
export function requireEkidMigrationSshSource(
  source: EkidMigrationManifestSource
): EkidMigrationSshManifestSource {
  if (isEkidMigrationLocalWslSource(source)) {
    throw new Error('ekid_migration_source_not_ssh')
  }
  return source
}
