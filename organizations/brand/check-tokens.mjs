#!/usr/bin/env node
// Copied into each site: fails if its tokens.css differs from tokens.lock.json. Usage: node check-tokens.mjs [folder]
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dir = resolve(process.argv[2] ?? import.meta.dirname)
const errors = []
const read = (name) => {
  try {
    return readFileSync(join(dir, name))
  } catch (error) {
    errors.push(`cannot read ${join(dir, name)}: ${error.code}`)
    return null
  }
}

const css = read('tokens.css')
const lockFile = read('tokens.lock.json')
let lock = null
if (lockFile) {
  try {
    lock = JSON.parse(lockFile.toString('utf8'))
    if (typeof lock !== 'object' || lock === null) {
      lock = null
      errors.push('tokens.lock.json is not a record')
    }
  } catch {
    errors.push('tokens.lock.json is not valid JSON')
  }
}

if (css && lock) {
  const formats = {
    version: /^\d+\.\d+\.\d+$/,
    commit: /^[\da-f]{40}$/,
    sha256: /^[\da-f]{64}$/
  }
  for (const [key, format] of Object.entries(formats)) {
    if (typeof lock[key] !== 'string' || !format.test(lock[key])) {
      errors.push(`tokens.lock.json: ${key} is missing or malformed`)
    }
  }
  const sha256 = createHash('sha256').update(css).digest('hex')
  if (sha256 !== lock.sha256) {
    errors.push(`tokens.css has SHA-256 ${sha256}, but tokens.lock.json records ${lock.sha256}`)
  }
  const version = css.toString('utf8').match(/^\/\* Generated from tokens\.json v(\S+)\. /)?.[1]
  if (version !== lock.version) {
    errors.push(`tokens.css is version ${version}, but tokens.lock.json records ${lock.version}`)
  }
}

for (const error of errors) {
  console.error(error)
}
if (errors.length) {
  process.exitCode = 1
} else {
  console.log(`tokens.css ${lock.version} matches tokens.lock.json`)
}
