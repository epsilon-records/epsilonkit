import type { EkidMigrationManifest } from '../../../../../shared/ekid-migration/ekid-migration-manifest'
import type { PersistedState } from '../../../../../shared/epsilonkit-profiles/persisted-state-types'
import { subtractEkidSourceWorktreeMetadata } from '../worktrees/ekid-source-worktree-metadata'
import { subtractEkidMigrationSourceAutomationState } from '../automations/ekid-source-automation-subtraction'
import { subtractEkidMigrationSourceWorkspaceSession } from '../sessions/ekid-source-workspace-session-subtraction'
import { subtractEkidMigrationClientState } from '../clients/ekid-source-client-subtraction'

/** Mutate a delta-view copy only. */
export function subtractEkidMigrationSourceDormantState(
  state: PersistedState,
  manifest: EkidMigrationManifest
): void {
  // Include state a downgraded build added even when the manifest had none.
  subtractEkidSourceWorktreeMetadata(state, manifest)
  subtractEkidMigrationSourceAutomationState(state, manifest)
  const dormant = manifest.payload.dormantState
  if (!dormant) {
    return
  }
  dormant.worktreeLineage.forEach((entry) => delete state.worktreeLineageById[entry.sourceKey])
  dormant.workspaceLineage.forEach(
    (entry) => delete state.workspaceLineageByChildKey[entry.sourceKey]
  )
  for (const preset of dormant.sparsePresets) {
    const remaining = (state.sparsePresetsByRepo[preset.repoId] ?? []).filter(
      (entry) => entry.id !== preset.id
    )
    if (remaining.length > 0) {
      state.sparsePresetsByRepo[preset.repoId] = remaining
    } else {
      delete state.sparsePresetsByRepo[preset.repoId]
    }
  }
  for (const entry of dormant.retiredWorktreeNames) {
    delete state.retiredWorktreeNamesByRepo?.[entry.repoId]
  }
  subtractEkidMigrationSourceWorkspaceSession(state, manifest)
  subtractEkidMigrationClientState(state, manifest)
  // Retain snapshot files: the prior durable profile and rollback evidence can still reference them.
}
