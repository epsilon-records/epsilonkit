import type { TelegramBotApiClient } from './telegram-bot-api'

export type Dest = {
  botId: string
  client: TelegramBotApiClient
  chatId: number
  kind: 'owner' | 'member' | 'group'
  name: string
  username?: string
  label: string
  seen: boolean
  lastSeenAt: number
}
