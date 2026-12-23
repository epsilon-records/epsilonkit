import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const SPEECH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['speech', 'openai-key', 'status'],
    summary: 'Show whether this host has an OpenAI key for cloud voice dictation',
    usage: 'epsilonkit speech openai-key status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['epsilonkit speech openai-key status --json']
  },
  {
    path: ['speech', 'openai-key', 'set'],
    summary: 'Save the OpenAI key cloud voice dictation uses on this host, read from stdin',
    usage: 'epsilonkit speech openai-key set [--json] < key-file',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Reads the key from stdin so it never lands in shell history or a process list.',
      'The host that runs dictation seals it, so a headless `eki serve` host can use it.'
    ],
    examples: [
      'printf %s "$OPENAI_API_KEY" | epsilonkit speech openai-key set',
      '$env:OPENAI_API_KEY | epsilonkit speech openai-key set'
    ]
  },
  {
    path: ['speech', 'openai-key', 'clear'],
    summary: 'Remove the OpenAI key cloud voice dictation uses on this host',
    usage: 'epsilonkit speech openai-key clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['epsilonkit speech openai-key clear']
  },
  {
    path: ['speech', 'fish-key', 'status'],
    summary: 'Show whether this host has a Fish Audio key for cloned voices',
    usage: 'epsilonkit speech fish-key status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['epsilonkit speech fish-key status --json']
  },
  {
    path: ['speech', 'fish-key', 'set'],
    summary: 'Save the Fish Audio key per-person cloned voices use on this host, read from stdin',
    usage: 'epsilonkit speech fish-key set [--json] < key-file',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Reads the key from stdin so it never lands in shell history or a process list.',
      'The host that speaks the reply seals it, so a headless `eki serve` host can use it.'
    ],
    examples: [
      'printf %s "$FISH_AUDIO_API_KEY" | epsilonkit speech fish-key set',
      '$env:FISH_AUDIO_API_KEY | epsilonkit speech fish-key set'
    ]
  },
  {
    path: ['speech', 'fish-key', 'clear'],
    summary: 'Remove the Fish Audio key cloned voices use on this host',
    usage: 'epsilonkit speech fish-key clear [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['epsilonkit speech fish-key clear']
  },
  {
    path: ['speech', 'voice', 'list'],
    summary: 'List the per-person voices saved on this host',
    usage: 'epsilonkit speech voice list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['epsilonkit speech voice list --json']
  },
  {
    path: ['speech', 'voice', 'remove'],
    summary: 'Remove one person\'s voice profile, and with it the pointer to their cloned voice',
    usage: 'epsilonkit speech voice remove --bot <bot-id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'bot'],
    examples: ['epsilonkit speech voice remove --bot bot-123']
  }
]
