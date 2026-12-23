import type { EkidMigrationCatalogState } from '../../../../shared/ekid-migration/ekid-migration-manifest'

export async function resolveDurableEkidCatalogMutation(
  mutate: () => Promise<EkidMigrationCatalogState>,
  read: () => Promise<EkidMigrationCatalogState>,
  accepted: (state: EkidMigrationCatalogState) => boolean
) {
  try {
    return await mutate()
  } catch (mutationError) {
    let observed: EkidMigrationCatalogState
    try {
      observed = await read()
    } catch {
      throw mutationError
    }
    if (!accepted(observed)) {
      throw mutationError
    }
  }
  // State reads may reflect unflushed mutations; an idempotent acknowledgment proves durability.
  return mutate()
}
