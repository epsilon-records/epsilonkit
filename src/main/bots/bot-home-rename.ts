// A slug (home folder) rename through the same store bot create and set write: validate, move, repoint.
import type { Bot } from '../../shared/bot-types'
import { BotFolderSchema } from '../../shared/bots/bot-record-schemas'
import { botHomeFolder, type BotHomeFilesystem, writeBotHome } from './bot-home'
import type { BotStore } from './bot-controller-store'
import { assertBotFolderFree, assertBotNameFree } from './bot-free-name'

type RenameDeps = { botsRoot: () => string; filesystem: BotHomeFilesystem }

/** Validates the name and/or home slug an update asks for, before anything is written. */
export function assertBotUpdatesAllowed(
  bots: readonly { id: string; name: string; folder: string }[],
  updates: { name?: string; folder?: string },
  botId: string
): void {
  if (updates.name !== undefined) {
    assertBotNameFree(bots, updates.name, botId)
  }
  if (updates.folder !== undefined) {
    assertBotFolderUpdatable(bots, updates.folder, botId)
  }
}

/** Validates a requested home slug against the update contract and the other bots. */
function assertBotFolderUpdatable(
  bots: readonly { id: string; folder: string }[],
  folder: string,
  botId: string
): void {
  if (!BotFolderSchema.safeParse(folder).success) {
    throw new Error('bot_slug_invalid')
  }
  assertBotFolderFree(bots, folder, botId)
}

/** Writes the home at the new name and repoints the folder workspace's name; a slug change moves the
 *  folder too. Moves first, then rolls the folder back if the writes fail, so a failed slug rename
 *  leaves the old folder. */
export async function persistBotHomeChange(
  deps: RenameDeps,
  store: Pick<BotStore, 'updateFolderWorkspace'>,
  from: Bot,
  to: Bot,
  writeHome: boolean
): Promise<void> {
  if (to.folder !== from.folder) {
    await renameBotHome(deps, store, from, to, writeHome)
    return
  }
  if (writeHome) {
    await writeBotHome(deps.filesystem, botHomeFolder(to, deps.botsRoot()), to)
  }
  if (to.name !== from.name) {
    store.updateFolderWorkspace(from.folderWorkspaceId, { name: to.name })
  }
}

/**
 * Moves a bot home to `to.folder`, repoints its folder workspace path (whose id is unchanged, so
 * chats, tabs and automations survive) and writes the home at the new path.
 */
async function renameBotHome(
  deps: RenameDeps,
  store: Pick<BotStore, 'updateFolderWorkspace'>,
  from: Bot,
  to: Bot,
  writeHome: boolean
): Promise<void> {
  const root = deps.botsRoot()
  const destination = botHomeFolder(to, root)
  if (!(await deps.filesystem.fileMissing(destination))) {
    throw new Error('bot_folder_taken')
  }
  await deps.filesystem.moveTree(botHomeFolder(from, root), destination)
  try {
    if (writeHome) {
      await writeBotHome(deps.filesystem, destination, to)
    }
    store.updateFolderWorkspace(from.folderWorkspaceId, {
      ...(to.name !== from.name ? { name: to.name } : {}),
      folderPath: destination
    })
  } catch (error) {
    await deps.filesystem.moveTree(destination, botHomeFolder(from, root)).catch(() => undefined)
    throw error
  }
}
