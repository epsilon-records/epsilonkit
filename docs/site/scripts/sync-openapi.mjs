// Copies repo-root `docs/openapi/` specs into `content/openapi/` so the docs
// app (a separate workspace root) can render them without escaping its dir.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const sourceDir = join(process.cwd(), '..', 'openapi')
const targetDir = join(process.cwd(), 'content', 'openapi')

if (existsSync(targetDir)) {
  rmSync(targetDir, { recursive: true })
}
mkdirSync(targetDir, { recursive: true })

let copied = 0
if (existsSync(sourceDir)) {
  for (const file of readdirSync(sourceDir)) {
    if (/\.(ya?ml|json)$/i.test(file)) {
      cpSync(join(sourceDir, file), join(targetDir, file))
      copied += 1
    }
  }
}

console.log(`sync-openapi: ${copied} spec file(s) in content/openapi/`)
