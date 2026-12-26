// Fails when any OpenAPI spec shipped for the docs site is not valid OpenAPI.
// Reads repo-root docs/openapi/ when present, else the synced content/openapi/.
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validate } from '@readme/openapi-parser'

const candidates = [join(process.cwd(), '..', 'openapi'), join(process.cwd(), 'content', 'openapi')]
const specDir = candidates.find((dir) => existsSync(dir))

if (!specDir) {
  console.error('check-openapi: no docs/openapi directory found')
  process.exit(1)
}

const files = readdirSync(specDir).filter((name) => /\.(ya?ml|json)$/i.test(name))
let failed = false

for (const file of files) {
  try {
    const result = await validate(join(specDir, file))
    const definition = result.specification ?? {}
    const version = typeof definition.openapi === 'string' ? definition.openapi : 'unknown'
    console.log(
      `check-openapi: ${file} valid (OpenAPI ${version}, ${Object.keys(definition.paths ?? {}).length} paths)`
    )
    for (const warning of result.warnings ?? []) {
      console.warn(`check-openapi: ${file} warning — ${warning.message}`)
    }
  } catch (error) {
    failed = true
    console.error(
      `check-openapi: ${file} INVALID — ${error instanceof Error ? error.message : error}`
    )
  }
}

if (files.length === 0) {
  console.log('check-openapi: no spec files yet; reference pages render placeholders')
}

if (failed) {
  process.exit(1)
}
