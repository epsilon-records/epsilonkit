import { homedir } from 'node:os'
import type { WebContents } from 'electron'
import { getDefaultPersistedState } from '../../../shared/epsilonkit-profiles/constants'
import type {
  OrcaConfigImportPlan,
  OrcaConfigImportPreview
} from '../../../shared/epsilonkit-profiles/orca-config-import-types'
import { validateImportSource } from '../../configuration-import/import-source-validation'
import { translateMain } from '../../i18n/main-i18n'
import type { Store } from '../../persistence/loading-store/store'
import { chooseOrcaDataDirectory } from './orca-config-choose-directory'
import { buildOrcaConfigImportPlans } from './orca-config-import-plan'
import {
  orcaConfigSourceLabel,
  OrcaConfigSourceError,
  readOrcaConfigSnapshot
} from './orca-config-source'

const ORCA_CONFIG_IMPORT_SOURCE_KINDS = ['chooseDirectory'] as const

/**
 * Read the chosen Orca folder and resolve both modes against the live target. The main process owns
 * the path (the renderer passes only a source kind), and the preview carries key names and counts,
 * never a secret value.
 */
export async function previewOrcaConfigImport(
  store: Store,
  source: unknown = { kind: 'chooseDirectory' },
  webContents?: WebContents
): Promise<OrcaConfigImportPreview> {
  const validatedSource = validateImportSource(source, ORCA_CONFIG_IMPORT_SOURCE_KINDS)
  if (!validatedSource) {
    return {
      found: false,
      error: translateMain(
        'settings.general.orcaConfigImport.invalidSource',
        'Invalid Orca configuration import source.'
      )
    }
  }

  const directory = await chooseOrcaDataDirectory(webContents)
  if (directory === null) {
    return { found: false, canceled: true }
  }

  try {
    const snapshot = readOrcaConfigSnapshot(directory)
    const defaults = getDefaultPersistedState(homedir())
    const plans = buildOrcaConfigImportPlans({
      importedSettings: snapshot.settings,
      importedUi: snapshot.ui,
      currentSettings: store.getSettings() as unknown as Record<string, unknown>,
      currentUi: store.getUI() as unknown as Record<string, unknown>,
      defaultSettings: defaults.settings as unknown as Record<string, unknown>,
      defaultUi: defaults.ui as unknown as Record<string, unknown>
    })
    return {
      found: true,
      sourceLabel: orcaConfigSourceLabel(directory),
      sourceKind: snapshot.kind,
      // The builder walks plain records; the allow-list has already bounded every key to the type.
      plans: plans as unknown as Record<'merge' | 'overwrite', OrcaConfigImportPlan>
    }
  } catch (error) {
    return {
      found: false,
      error:
        error instanceof OrcaConfigSourceError
          ? error.message
          : translateMain(
              'settings.general.orcaConfigImport.readFailed',
              'Could not read the Orca configuration in that folder.'
            )
    }
  }
}
