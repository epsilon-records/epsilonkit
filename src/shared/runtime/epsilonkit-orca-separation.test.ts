import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { isManagedScriptPathValue } from '../../main/agent-hooks/installation/commands/managed-hook-command-ownership'
import { AMP_PLUGIN_FILE } from '../../main/amp/agent-status-plugin-source'
import { shouldRepairOrphanedWindowsHookCommand } from '../../main/agent-hooks/installation/commands/windows-guarded-cmd-hook-command'
import { OPENCODE_PLUGIN_ENTRIES } from '../../main/agent-hooks/installation/local-agent-hook-footprint-markers'
import { PI_EXTENSION_FILES } from '../../main/agent-hooks/installation/opencode-pi-plugin-hook-files'
import { ANTIGRAVITY_HOOK_BUNDLE_NAME } from '../../main/antigravity/hook-events'
import { isRetiredCodexHookCommand } from '../../main/codex/hooks/reconciliation/codex-hook-retired-commands'
import { DSH_HOOK_MARKERS } from '../../main/dsh/dsh-home-patch'
import { HERMES_PLUGIN_NAME } from '../../main/hermes/hermes-managed-plugin-source'
import { KIMI_MANAGED_HOOK_MARKERS } from '../../main/kimi/kimi-hook-config-toml'
import { KIRO_STANDALONE_HOOKS_FILE_NAME } from '../../main/kiro/standalone-hook-settings'
import { mcpAgentFileMarkers } from '../../main/mcp-servers/agent-files/mcp-agent-file-entry'
import {
  CLAUDE_HOOK_PLUGIN_NAME,
  CLAUDE_MANAGED_HOOK_COMMAND_PATTERN
} from '../agent-hook-listener/providers/claude/claude-hook-plugin'
import { CLAUDE_AGENT_VIEW_PLUGIN } from '../agent-hook-listener/providers/claude/view/claude-agent-view-constants'
import { isJcodeManagedCommand } from '../../main/jcode/hook-settings'

/** EpsilonKit runs beside Orca on one computer, so it must never share Orca's folders, services or hooks. */
const SHARED_WITH_ORCA = [
  String.raw`(homedir\(\)|[hH]ome|homeDir|homePath|loginHome), *['"]\.orca['"]`,
  String.raw`(\$HOME|\$\{HOME-\}|\$\{home\})/\.orca/`,
  String.raw`Application Support['"], *['"]orca['"]`,
  String.raw`com\.stablyai\.orca`,
  String.raw`github\.com/stablyai/orca/releases`,
  String.raw`\.orca\[`,
  String.raw`\.orca-(remote|relay['"/]|wsl/|publishing)`,
  String.raw`\.(local/share|cache)/orca([^a-z-]|$)`,
  String.raw`'(share|\.cache)', 'orca'`,
  String.raw`\['orca', 'appimage'\]`,
  String.raw`'\.local', 'bin', 'orca(-ide)?'`,
  String.raw`/usr/(local/)?bin/orca-ide`,
  String.raw`/opt/Orca|Applications/Orca\.app`,
  String.raw`dpkg/info/orca-ide`
]

/** Names EpsilonKit writes into folders that other tools own, where Orca writes its own. */
const NAMES_IN_AGENT_FOLDERS = [
  ...PI_EXTENSION_FILES,
  ...OPENCODE_PLUGIN_ENTRIES,
  ...DSH_HOOK_MARKERS,
  ...Object.values(KIMI_MANAGED_HOOK_MARKERS),
  HERMES_PLUGIN_NAME,
  ANTIGRAVITY_HOOK_BUNDLE_NAME,
  AMP_PLUGIN_FILE,
  KIRO_STANDALONE_HOOKS_FILE_NAME,
  CLAUDE_AGENT_VIEW_PLUGIN,
  CLAUDE_HOOK_PLUGIN_NAME,
  ...Object.values(mcpAgentFileMarkers('/Users/me/Library/Application Support/epsilonkit'))
]

function sourceLinesMatching(pattern: string): string[] {
  try {
    return execFileSync(
      'git',
      [
        'grep',
        '-nE',
        pattern,
        '--',
        'src/main',
        'src/shared',
        'src/wsl-guest',
        'src/cli',
        ':!src/cli/skills',
        ':!*.test.*',
        // The first start only reads Orca's setup to copy it, and never writes there.
        ':!src/main/orca-first-start/orca-setup-location.ts'
      ],
      { encoding: 'utf8' }
    )
      .split('\n')
      .filter(Boolean)
  } catch (error) {
    // git grep exits 1 when nothing matches.
    if ((error as { status?: number }).status === 1) {
      return []
    }
    throw error
  }
}

describe('separation from Orca', () => {
  it.each(SHARED_WITH_ORCA)('does not use an Orca location: %s', (pattern) => {
    expect(sourceLinesMatching(pattern)).toEqual([])
  })

  it.each(NAMES_IN_AGENT_FOLDERS)('uses its own name in agent folders: %s', (name) => {
    expect(name).toMatch(/epsilonkit/i)
    expect(name).not.toMatch(/orca/i)
  })

  it("does not repair, retire or count Orca's hooks as its own", () => {
    const orca = 'C:\\Users\\me\\.orca\\agent-hooks\\claude-hook.cmd'
    const own = orca.replace('.orca', '.epsilonkit')
    expect(shouldRepairOrphanedWindowsHookCommand(orca)).toBe(false)
    expect(shouldRepairOrphanedWindowsHookCommand(own)).toBe(true)
    const claude = new RegExp(CLAUDE_MANAGED_HOOK_COMMAND_PATTERN)
    expect(claude.test('/Users/me/.orca/agent-hooks/claude-hook.sh')).toBe(false)
    expect(claude.test('/Users/me/.epsilonkit/agent-hooks/claude-hook.sh')).toBe(true)
    const retired = (folder: string): string =>
      `/bin/sh "/Users/me/${folder}/agent-hooks/codex-hook.sh"`
    expect(isRetiredCodexHookCommand(retired('Library/Application Support/orca'))).toBe(false)
    expect(isRetiredCodexHookCommand(retired('Library/Application Support/epsilonkit'))).toBe(true)
  })

  it('leaves Orca hooks in shared agent settings alone', () => {
    const scripts = new Set(['claude-hook.sh'])
    for (const folder of [
      '/Users/me/.orca',
      '/Users/me/Library/Application Support/orca',
      'C:\\Users\\me\\.orca'
    ]) {
      const separator = folder.includes('\\') ? '\\' : '/'
      const path = [folder, 'agent-hooks', 'claude-hook.sh'].join(separator)
      expect(isManagedScriptPathValue(path, scripts)).toBe(false)
    }
    expect(
      isManagedScriptPathValue('/Users/me/.epsilonkit/agent-hooks/claude-hook.sh', scripts)
    ).toBe(true)
    expect(isJcodeManagedCommand("'/Users/me/.orca/agent-hooks/jcode-hook.sh'")).toBe(false)
    expect(isJcodeManagedCommand("'/Users/me/.epsilonkit/agent-hooks/jcode-hook.sh'")).toBe(true)
  })
})
