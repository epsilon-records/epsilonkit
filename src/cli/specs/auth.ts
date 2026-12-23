import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

// Separate from `eki account` (agent accounts): this is the host's own EpsilonKit account.
export const AUTH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['auth', 'login'],
    summary: "Sign this host's EpsilonKit in to your EpsilonKit account",
    usage: 'eki auth login [--org <id|name>] [--switch] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'org', 'switch'],
    notes: [
      'Prints a link to open in any browser, and a code. Sign in there, check the page shows the same code, and approve; nothing is pasted back.',
      'The running EpsilonKit on this host keeps the sign-in; this command never writes it. Start EpsilonKit on this host first.',
      '--switch replaces an account that is already signed in. --org picks the organization when you belong to more than one.'
    ],
    examples: ['eki auth login', 'eki auth login --org Acme', 'eki auth login --switch']
  },
  {
    path: ['auth', 'status'],
    summary: "Show which EpsilonKit account this host's EpsilonKit is signed in to",
    usage: 'eki auth status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['Exits 0 when signed in and 1 otherwise.'],
    examples: ['eki auth status']
  },
  {
    path: ['auth', 'logout'],
    summary: "Sign this host's EpsilonKit out of its EpsilonKit account",
    usage: 'eki auth logout [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['eki auth logout']
  }
]
