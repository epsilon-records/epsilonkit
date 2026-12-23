import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const getEpsilonKitAccountSettingsSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('auto.components.settings.epsilonkitAccount.account', 'EpsilonKit account'),
    description: translate(
      'auto.components.settings.epsilonkitAccount.searchDescription',
      'Sign in or out of the account used by Artifacts and EpsilonKit Relay.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'auto.components.settings.epsilonkitAccount.keywordAccount',
        'account'
      ),
      ...translateSearchKeyword('auto.components.settings.epsilonkitAccount.keywordLogin', 'login'),
      ...translateSearchKeyword(
        'auto.components.settings.epsilonkitAccount.keywordLogout',
        'logout'
      ),
      ...translateSearchKeyword(
        'auto.components.settings.epsilonkitAccount.keywordSignIn',
        'sign in'
      ),
      ...translateSearchKeyword(
        'auto.components.settings.epsilonkitAccount.keywordSignOut',
        'sign out'
      ),
      ...translateSearchKeyword('auto.components.settings.epsilonkitAccount.keywordRelay', 'relay'),
      ...translateSearchKeyword('auto.components.settings.epsilonkitAccount.keywordCloud', 'cloud')
    ]
  }
])
