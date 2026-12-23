import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const BOT_RENAME_COMMAND_SPEC: CommandSpec = {
  path: ['bot', 'rename'],
  summary: 'Rename a bot’s display name and/or its home folder (slug)',
  usage:
    'eki bot rename --bot <name-or-id> [--name "<First Last (Title)>"] [--slug <folder-name>] [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'bot', 'name', 'slug'],
  notes: [
    'A bot lives on the computer that runs the command, in ~/.orca/bots/<slug>.',
    'Pass --name, --slug, or both. A display name another bot holds is refused (bot_name_taken); a name must not hold control characters or pass 64 characters.',
    'The slug is the folder under ~/.orca/bots. It is lowercase letters, digits and single hyphens; a slug another bot holds or a folder already on disk is refused (bot_folder_taken). Renaming the slug moves the folder and repoints the bot’s home workspace in one step, so its chats, tabs and automations stay reachable. It is written through bots.update, never by editing bot.json.'
  ]
}
