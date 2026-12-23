import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export function resultCountLabel(count: number, t: Translate = translate): string {
  return count === 1
    ? t('auto.components.settings.PluginManager.resultCountOne', '1 plugin matches')
    : t('auto.components.settings.PluginManager.resultCount', '{{value0}} plugins match', {
        value0: count
      })
}
