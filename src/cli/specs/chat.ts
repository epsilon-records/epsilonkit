import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const CHAT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['chat', 'approvals'],
    hidden: true,
    summary: 'Inspect one-time decisions for the local TUI',
    usage: 'eki chat approvals --session <id> --json',
    allowedFlags: [...GLOBAL_FLAGS, 'session']
  },
  {
    path: ['chat', 'decide'],
    hidden: true,
    destructive: true,
    summary: 'Submit a reviewed one-time decision',
    usage: 'eki chat decide --session <id> --review <token> --option <id> --json',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'review', 'option'],
    valueFlags: ['review', 'option']
  },
  {
    path: ['chat', 'rename'],
    summary: 'Rename a chat tab',
    usage: 'eki chat rename [--session <id>] --name <text> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'session', 'name'],
    notes: [
      '--session takes the chat session id `eki agent launch` prints, the `epsilonkit_session_id:` ID `eki agent list` prints, or a copied chat tab ID. Run inside a chat, it defaults to that chat; with --environment it is required.',
      'The name shows in the tab, the sidebar, Session History and on paired phones, the same as renaming the tab by hand.'
    ],
    examples: [
      'eki chat rename --name "Migrate auth to OAuth"',
      'eki chat rename --session <sessionId> --name "Release notes" --json'
    ]
  }
]
