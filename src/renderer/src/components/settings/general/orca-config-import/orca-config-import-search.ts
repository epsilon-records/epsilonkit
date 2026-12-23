import type { SettingsSearchEntry } from '../../search/settings-search'

export const ORCA_CONFIG_IMPORT_SECTION_ID = 'general-orca-config-import'

export function getOrcaConfigImportSearchEntry(): SettingsSearchEntry {
  return {
    title: 'Import from Orca',
    description:
      'Bring settings and interface preferences from an Orca data folder into EpsilonKit, by merge or overwrite.',
    keywords: [
      'import',
      'orca',
      'configuration',
      'settings',
      'migrate',
      'merge',
      'overwrite',
      'transfer'
    ],
    targetSectionId: ORCA_CONFIG_IMPORT_SECTION_ID
  }
}
