// `eki bot rename`: changes a bot's display name and/or its home slug through the same
// `bots.update` store `bot create` and `bot set` write. It never edits bot.json by hand.
import type { Bot } from '../../shared/bot-types'
import { getPresentStringFlag, getRequiredStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { callBots, findBot } from './bot'

/** An older host whose bots.update cannot take the slug field. */
const isUnsupportedFolderError = (error: unknown) =>
  error instanceof RuntimeClientError &&
  error.code === 'invalid_argument' &&
  /unrecognized key.*folder/i.test(error.message)

export const BOT_RENAME_HANDLERS: Record<string, CommandHandler> = {
  'bot rename': async ({ flags, client, json }) => {
    const selector = getRequiredStringFlag(flags, 'bot')
    const name = getPresentStringFlag(flags, 'name')
    const folder = getPresentStringFlag(flags, 'slug')
    if (name === undefined && folder === undefined) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Pass --name, --slug, or both to rename a bot.'
      )
    }
    const bot = await findBot(client, selector)
    let result: Awaited<ReturnType<typeof callBots<{ bot: Bot }>>>
    try {
      result = await callBots<{ bot: Bot }>(client, 'bots.update', {
        botId: bot.id,
        updates: {
          ...(name !== undefined ? { name } : {}),
          ...(folder !== undefined ? { folder } : {})
        }
      })
    } catch (error) {
      if (isUnsupportedFolderError(error)) {
        throw new RuntimeClientError(
          'incompatible_runtime',
          'The host running this bot is on an older EpsilonKit build that cannot rename a bot’s home folder yet. Update EpsilonKit on that host, or rename only its display name.'
        )
      }
      throw error
    }
    printResult(result, json, ({ bot: updated }) => {
      const renames = [
        ...(updated.name !== bot.name ? [`name to ${updated.name}`] : []),
        ...(updated.folder !== bot.folder ? [`slug to ${updated.folder}`] : [])
      ]
      return renames.length > 0
        ? `Renamed ${bot.name} (${renames.join(', ')}). Its home is ~/.orca/bots/${updated.folder}.`
        : `${updated.name} already has those names.`
    })
  }
}
