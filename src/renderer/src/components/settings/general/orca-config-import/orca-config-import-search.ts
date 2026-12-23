import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const ORCA_CONFIG_IMPORT_SECTION_ID = 'general-orca-config-import'

export const getOrcaConfigImportSearchEntry = createLocalizedCatalog(() => ({
  title: translate('settings.general.orcaConfigImport.search.title', 'Import from Orca'),
  description: translate(
    'settings.general.orcaConfigImport.search.description',
    'Bring settings and interface preferences from an Orca data folder into EpsilonKit, by merge or overwrite.'
  ),
  keywords: [
    // Keep the product name searchable without translation.
    'Orca',
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.import', 'import'),
    ...translateSearchKeyword(
      'settings.general.orcaConfigImport.search.configuration',
      'configuration'
    ),
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.settings', 'settings'),
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.migrate', 'migrate'),
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.merge', 'merge'),
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.overwrite', 'overwrite'),
    ...translateSearchKeyword('settings.general.orcaConfigImport.search.transfer', 'transfer')
  ],
  targetSectionId: ORCA_CONFIG_IMPORT_SECTION_ID
}))
