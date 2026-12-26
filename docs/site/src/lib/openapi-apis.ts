import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type RegisteredApi = {
  id: string
  name: string
  summary: string
}

// One entry per spec file in repo-root docs/openapi/ (synced to
// content/openapi/ by scripts/sync-openapi.mjs at prebuild time).
export const registeredApis: RegisteredApi[] = [
  {
    id: 'gateway',
    name: 'Gateway API',
    summary: 'The EpsilonKit gateway HTTP API: request routing and session fan-out.'
  },
  {
    id: 'epsilokit-id',
    name: 'EpsilonKit ID API',
    summary: 'Sign-in, OAuth and identity endpoints behind EpsilonKit accounts.'
  }
]

const specDir = join(/*turbopackIgnore: true*/ process.cwd(), 'content', 'openapi')

export function loadOpenApiSpec(id: string): string | null {
  for (const extension of ['yaml', 'yml', 'json']) {
    const file = join(/*turbopackIgnore: true*/ specDir, `${id}.${extension}`)
    if (existsSync(file)) {
      return readFileSync(file, 'utf8')
    }
  }
  return null
}
