import type { Bot } from '../../../../../shared/bot-types'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'

export type SenderNamingStore = {
  getSettings?: () => Partial<Pick<GlobalSettings, 'tabAutoGenerateTitle' | 'botsEnabled'>>
  getBots?: () => readonly Pick<Bot, 'name' | 'folderWorkspaceId'>[]
}

export function readGeneratedTitlesEnabled(store: SenderNamingStore | null | undefined): boolean {
  return store?.getSettings?.()?.tabAutoGenerateTitle === true
}
