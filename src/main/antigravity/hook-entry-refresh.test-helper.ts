import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi } from 'vitest'

export const home = vi.hoisted(() => ({ dir: '' }))

export function seedWindowsLaunchers(): void {
  if (process.platform !== 'win32') {
    return
  }
  const dir = join(home.dir, '.orca', 'agent-hooks')
  mkdirSync(dir, { recursive: true })
  for (const name of [
    'antigravity-hook.cmd',
    'antigravity-pre-invocation.cmd',
    'antigravity-post-invocation.cmd',
    'antigravity-stop.cmd',
    'antigravity-pre-tool-use.cmd',
    'antigravity-post-tool-use.cmd'
  ]) {
    writeFileSync(join(dir, name), '@echo off\r\n')
  }
}
