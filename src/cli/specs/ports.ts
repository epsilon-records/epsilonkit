import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PORTS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['ports'],
    summary: 'List the listening ports EpsilonKit detected for a workspace',
    usage: 'eki ports [--worktree <selector>] [--all] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'all'],
    notes: [
      'Defaults to the EpsilonKit workspace that contains the current directory.',
      'Scans the host the workspace runs on and lists the ports EpsilonKit tied to it, by process working directory (match=cwd) or command line (match=command).',
      '--all lists every listener found on that host, including other workspaces and processes EpsilonKit could not tie to one. A native folder workspace needs --all, because EpsilonKit does not tie ports to folders.',
      'url is the address the dev server printed in an EpsilonKit terminal; it is missing when EpsilonKit did not see one.'
    ],
    examples: [
      'eki ports',
      'eki ports --worktree branch:feature/login --json',
      'eki ports --all',
      "eki ports --json | jq -r '.result.ports[0].advertisedUrl'"
    ]
  }
]
