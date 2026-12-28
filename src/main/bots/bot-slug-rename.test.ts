import { access, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import type { Bot } from '../../shared/bot-types'
import { makeTestBot } from '../../shared/bots/bot.test-fixture'
import { BotUpdate } from '../../shared/rpc-contract/bots-lifecycle-params'
import type { RuntimeStore } from '../runtime/construction/runtime-store-contract'
import { BotController } from './bot-controller'
import { localBotHomeFilesystem, writeBotHome } from './bot-home'

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

type Workspace = { id: string; folderPath: string; name: string }

async function harness(initial: Bot[]): Promise<{
  botsRoot: string
  bots: BotController
  saved: (id: string) => Bot | undefined
  workspace: (id: string) => Workspace | undefined
}> {
  const botsRoot = await mkdtemp(join(tmpdir(), 'orca-bot-slug-'))
  tempDirs.push(botsRoot)
  let savedBots = initial.map((bot) => ({ ...bot }))
  const workspaces = new Map<string, Workspace>(
    initial.map((bot) => [
      bot.folderWorkspaceId,
      { id: bot.folderWorkspaceId, folderPath: join(botsRoot, bot.folder), name: bot.name }
    ])
  )
  for (const bot of initial) {
    await writeBotHome(localBotHomeFilesystem, join(botsRoot, bot.folder), bot)
  }
  const store = {
    getBots: () => savedBots,
    getBotsIncludingPending: () => savedBots,
    saveBot: (next: Bot) => {
      savedBots = savedBots.map((bot) => (bot.id === next.id ? next : bot))
    },
    removeBot: () => {},
    getProjectGroups: () => [],
    createProjectGroup: () => ({ id: 'pg', name: 'Bots', hidden: true, createdAt: 0 }),
    getFolderWorkspaces: () => [...workspaces.values()],
    updateFolderWorkspace: (id: string, updates: Partial<Workspace>) => {
      const workspace = workspaces.get(id)
      if (!workspace) {
        return null
      }
      Object.assign(workspace, updates)
      return workspace
    },
    flushPendingOrThrowAsync: async () => {}
  }
  const bots = new BotController({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the bot-store subset above is read.
    getStore: () => store as unknown as RuntimeStore,
    notifyBotsWritten: () => {},
    createFolderWorkspace: async () => {
      throw new Error('unused')
    },
    deleteFolderWorkspace: async () => {},
    deleteBotAutomations: async () => {},
    botsRoot: () => botsRoot,
    slackIconsRoot: () => join(botsRoot, 'icons'),
    filesystem: localBotHomeFilesystem
  })
  return {
    botsRoot,
    bots,
    saved: (id) => savedBots.find((bot) => bot.id === id),
    workspace: (id) => workspaces.get(id)
  }
}

it('renames a bot slug, moves its home and repoints the workspace, keeping it reachable', async () => {
  const bot = makeTestBot({ id: 'bot-1', name: 'Reviewer', folder: 'reviewer' })
  const { botsRoot, bots, saved, workspace } = await harness([bot])

  const next = await bots.update(bot.id, { folder: 'code-reviewer' })

  expect(next.folder).toBe('code-reviewer')
  expect(saved(bot.id)?.folder).toBe('code-reviewer')
  // The workspace id is unchanged, so journal rows keyed folder:<id> still reach the bot's chats.
  expect(next.folderWorkspaceId).toBe(bot.folderWorkspaceId)
  expect(workspace(bot.folderWorkspaceId)?.folderPath).toBe(join(botsRoot, 'code-reviewer'))
  await expect(access(join(botsRoot, 'reviewer'))).rejects.toThrow()
  const mirror = JSON.parse(
    await readFile(join(botsRoot, 'code-reviewer', 'bot.json'), 'utf8')
  ) as { name: string; id: string }
  expect(mirror).toMatchObject({ id: bot.id, name: 'Reviewer' })
  // Reachable: bots.list (the controller's list) still returns it, homed at the new folder.
  expect(bots.list()).toEqual([next])
})

it('updates the display name without moving the folder', async () => {
  const bot = makeTestBot({ id: 'bot-1', name: 'Reviewer', folder: 'reviewer' })
  const { botsRoot, bots, workspace } = await harness([bot])

  const next = await bots.update(bot.id, { name: 'Code Reviewer' })

  expect(next.name).toBe('Code Reviewer')
  expect(next.folder).toBe('reviewer')
  expect(workspace(bot.folderWorkspaceId)?.name).toBe('Code Reviewer')
  await expect(access(join(botsRoot, 'reviewer', 'bot.json'))).resolves.toBeUndefined()
})

it('refuses a slug another bot holds without touching the folder', async () => {
  const first = makeTestBot({ id: 'bot-1', name: 'Reviewer', folder: 'reviewer' })
  const second = makeTestBot({
    id: 'bot-2',
    name: 'Other',
    folder: 'other',
    folderWorkspaceId: 'w2'
  })
  const { botsRoot, bots } = await harness([first, second])

  await expect(bots.update(first.id, { folder: 'other' })).rejects.toThrow('bot_folder_taken')
  expect((await bots.list()).map((bot) => bot.folder).sort()).toEqual(['other', 'reviewer'])
  await expect(access(join(botsRoot, 'reviewer'))).resolves.toBeUndefined()
})

it('refuses a slug that is not a folder name', async () => {
  const bot = makeTestBot({ id: 'bot-1', name: 'Reviewer', folder: 'reviewer' })
  const { bots, botsRoot } = await harness([bot])

  await expect(bots.update(bot.id, { folder: 'Not A Slug' })).rejects.toThrow('bot_slug_invalid')
  await expect(access(join(botsRoot, 'reviewer'))).resolves.toBeUndefined()
})

it('refuses a slug whose folder already exists on disk', async () => {
  const bot = makeTestBot({ id: 'bot-1', name: 'Reviewer', folder: 'reviewer' })
  const { bots, botsRoot } = await harness([bot])
  await mkdir(join(botsRoot, 'stray-folder'))

  await expect(bots.update(bot.id, { folder: 'stray-folder' })).rejects.toThrow('bot_folder_taken')
})

it('validates the slug shape in the update contract', () => {
  expect(BotUpdate.safeParse({ botId: 'b', updates: { folder: 'good-slug-2' } }).success).toBe(true)
  expect(BotUpdate.safeParse({ botId: 'b', updates: { folder: 'Bad Slug' } }).success).toBe(false)
  expect(BotUpdate.safeParse({ botId: 'b', updates: { folder: 'under_score' } }).success).toBe(
    false
  )
  expect(BotUpdate.safeParse({ botId: 'b', updates: { name: 'Fine' } }).success).toBe(true)
})
