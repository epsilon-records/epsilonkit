#!/usr/bin/env node
// Company policy manifest (Slack-app-manifest style) for EpsilonKit.
// Canonical file: organizations/policies/manifest.json. The GUI edits this same
// manifest, so GUI and manifest paths cannot diverge. YAML manifests are accepted
// by converting them to this JSON shape (see README).
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const DIR = import.meta.dirname
export const DEFAULT_MANIFEST = join(DIR, 'manifest.json')
export const STATUSES = ['active', 'draft', 'superseded']

export function manifestPath(value = process.env.EPSILONKIT_POLICY_MANIFEST) {
  return resolve(value || DEFAULT_MANIFEST)
}

export function validateManifest(manifest, { fileExists = () => true } = {}) {
  const errors = []
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return ['manifest must be an object']
  }
  for (const key of Object.keys(manifest)) {
    if (
      ![
        'schema_version',
        'id',
        'title',
        'owner',
        'effective_date',
        'channels',
        'policies'
      ].includes(key)
    ) {
      errors.push(`manifest has unknown field ${key}`)
    }
  }
  if (manifest.schema_version !== 1) {
    errors.push('schema_version must be 1')
  }
  if (typeof manifest.id !== 'string' || !manifest.id.trim()) {
    errors.push('id is required')
  }
  if (typeof manifest.title !== 'string' || !manifest.title.trim()) {
    errors.push('title is required')
  }
  if (typeof manifest.owner !== 'string' || !manifest.owner.trim()) {
    errors.push('owner is required')
  }
  if (
    typeof manifest.effective_date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(manifest.effective_date)
  ) {
    errors.push('effective_date must be YYYY-MM-DD')
  }
  if (
    !manifest.channels ||
    typeof manifest.channels !== 'object' ||
    Array.isArray(manifest.channels)
  ) {
    errors.push('channels must be an object')
  } else {
    for (const [channel, enabled] of Object.entries(manifest.channels)) {
      if (channel === 'note') {
        if (typeof enabled !== 'string') {
          errors.push('channels.note must be text')
        }
        continue
      }
      if (typeof enabled !== 'boolean') {
        errors.push(`channels.${channel} must be a boolean`)
      }
    }
  }
  if (!Array.isArray(manifest.policies)) {
    errors.push('policies must be an array')
    return errors
  }
  const ids = new Set()
  for (const policy of manifest.policies) {
    if (!policy || typeof policy !== 'object') {
      errors.push('policy must be an object')
      continue
    }
    for (const key of Object.keys(policy)) {
      if (!['id', 'title', 'path', 'version', 'status'].includes(key)) {
        errors.push(`policy ${policy.id} has unknown field ${key}`)
      }
    }
    if (typeof policy.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(policy.id)) {
      errors.push(`invalid policy id: ${policy.id}`)
    }
    if (ids.has(policy.id)) {
      errors.push(`duplicate policy id: ${policy.id}`)
    }
    ids.add(policy.id)
    if (typeof policy.title !== 'string' || !policy.title.trim()) {
      errors.push(`policy ${policy.id} needs a title`)
    }
    if (typeof policy.path !== 'string' || !/^[a-z0-9][a-z0-9.-]*\.md$/.test(policy.path)) {
      errors.push(`policy ${policy.id} path must be a .md file`)
    }
    if (policy.path && !fileExists(join(DIR, policy.path))) {
      errors.push(`policy file missing: ${policy.path}`)
    }
    if (
      typeof policy.version !== 'number' ||
      !Number.isInteger(policy.version) ||
      policy.version < 1
    ) {
      errors.push(`policy ${policy.id} version must be a positive integer`)
    }
    if (!STATUSES.includes(policy.status)) {
      errors.push(`policy ${policy.id} status must be one of ${STATUSES.join(', ')}`)
    }
  }
  return errors
}

export function loadManifest(file = manifestPath()) {
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const errors = validateManifest(manifest)
  if (errors.length) {
    throw new Error(`invalid manifest:\n- ${errors.join('\n- ')}`)
  }
  return manifest
}

export function saveManifest(manifest, file = manifestPath()) {
  const errors = validateManifest(manifest)
  if (errors.length) {
    throw new Error(`invalid manifest:\n- ${errors.join('\n- ')}`)
  }
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o644 })
  renameSync(tmp, file)
  return manifest
}

export function setPolicy(manifest, policy) {
  const index = manifest.policies.findIndex((p) => p.id === policy.id)
  if (index === -1) {
    manifest.policies.push(policy)
  } else {
    manifest.policies[index] = { ...manifest.policies[index], ...policy }
  }
  return manifest
}

export function setChannel(manifest, channel, enabled) {
  manifest.channels[channel] = enabled
  return manifest
}

function parseFlags(args) {
  const out = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('--')) {
      continue
    }
    const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    const next = args[i + 1]
    if (next === undefined || next.startsWith('--')) {
      out[key] = true
    } else {
      out[key] = next
      i++
    }
  }
  return out
}

function main(argv) {
  const [command, ...rest] = argv
  const file = manifestPath()
  const flags = parseFlags(rest)
  let result
  switch (command) {
    case 'validate': {
      const errors = validateManifest(JSON.parse(readFileSync(file, 'utf8')))
      if (errors.length) {
        console.error(errors.join('\n'))
        process.exit(1)
      }
      result = { ok: true }
      break
    }
    case 'show':
      result = loadManifest(file)
      break
    case 'set-policy':
      result = saveManifest(
        setPolicy(loadManifest(file), {
          id: flags.id,
          title: flags.title,
          path: flags.path,
          version: Number(flags.version),
          status: flags.status
        }),
        file
      )
      break
    case 'set-channel':
      result = saveManifest(
        setChannel(loadManifest(file), flags.channel, flags.enabled !== 'false'),
        file
      )
      break
    default:
      console.error('Usage: manifest.mjs <validate|show|set-policy|set-channel> ...')
      process.exit(1)
  }
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2))
}
