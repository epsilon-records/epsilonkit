import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { isManagedScriptPathValue } from '../../main/agent-hooks/installation/commands/managed-hook-command-ownership'
import { isJcodeManagedCommand } from '../../main/jcode/hook-settings'

/** EpsilonKit runs beside Orca on one computer, so it must never share Orca's folders, services or hooks. */
const SHARED_WITH_ORCA = [
  String.raw`(homedir\(\)|[hH]ome|homeDir|homePath|loginHome), *['"]\.orca['"]`,
  String.raw`(\$HOME|\$\{HOME-\}|\$\{home\})/\.orca/`,
  String.raw`Application Support['"], *['"]orca['"]`,
  String.raw`com\.stablyai\.orca`,
  String.raw`github\.com/stablyai/orca/releases`
]

function sourceLinesMatching(pattern: string): string[] {
  try {
    return execFileSync(
      'git',
      ['grep', '-nE', pattern, '--', 'src/main', 'src/shared', 'src/cli', ':!*.test.*'],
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
