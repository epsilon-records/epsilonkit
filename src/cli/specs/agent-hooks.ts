import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const AGENT_HOOK_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['agent', 'hooks', 'prepare-codex'],
    summary: "Prepare a WSL pane's EpsilonKit-managed Codex home before a shell launch",
    usage: 'eki agent hooks prepare-codex',
    allowedFlags: [...LOCAL_COMMAND_FLAGS]
  },
  {
    path: ['agent', 'hooks', 'status'],
    summary:
      'Show whether EpsilonKit-managed agent status hooks are enabled locally and on SSH hosts',
    usage: 'eki agent hooks status [--environment <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: [
      'eki agent hooks status',
      'eki agent hooks status --environment my-ssh-host',
      'eki agent hooks status --json'
    ]
  },
  {
    path: ['agent', 'hooks', 'off'],
    summary: 'Disable EpsilonKit-managed agent status hooks and remove local hook entries',
    usage: 'eki agent hooks off [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['eki agent hooks off']
  },
  {
    path: ['agent', 'hooks', 'on'],
    summary: 'Enable EpsilonKit-managed agent status hooks',
    usage: 'eki agent hooks on [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['eki agent hooks on']
  }
]
