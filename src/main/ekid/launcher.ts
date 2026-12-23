import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { EKID_SERVER_ENTRY_FILENAME } from '../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import {
  assertEkidServerRuntime,
  handoffToBundledEkid
} from './runtime-launch/ekid-bundled-runtime'
import { EKID_EXIT_CONFIGURATION } from './serve-startup/ekid-configuration-exit'
import { enableManagedEkidCompileCache } from './runtime-launch/ekid-compile-cache'

declare const EKID_SERVER_SHA256: string

let loadServer: (() => void) | undefined

try {
  if (!handoffToBundledEkid()) {
    assertEkidServerRuntime()
    const entry = realpathSync(process.argv[1] ?? __filename)
    const server = join(dirname(entry), EKID_SERVER_ENTRY_FILENAME)
    if (createHash('sha256').update(readFileSync(server)).digest('hex') !== EKID_SERVER_SHA256) {
      throw new Error('The EpsilonKit server does not match its launcher')
    }
    loadServer = () => {
      enableManagedEkidCompileCache(dirname(entry))
      createRequire(entry)(server)
    }
  }
} catch (error) {
  console.error('ekid: failed to launch:', error)
  process.exit(EKID_EXIT_CONFIGURATION)
}

loadServer?.()
