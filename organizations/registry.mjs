#!/usr/bin/env node
// Organization-as-Code registry for EpsilonKit.
// Canonical data lives in organizations/rsi.json; every mutation validates the
// whole registry and appends an auditable event to organizations/sync-events.jsonl.
import { readFileSync, renameSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export const ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/
export const DEFAULT_REGISTRY = resolve(import.meta.dirname, 'rsi.json')
export const EVENTS_FILE = resolve(import.meta.dirname, 'sync-events.jsonl')

export function registryPath(value = process.env.EPSILONKIT_ORGANIZATIONS_FILE) {
  return resolve(value || DEFAULT_REGISTRY)
}

export function validateUrl(value, field, { optional = true } = {}) {
  if (value == null || value === '') {
    if (optional) {
      return null
    }
    throw new Error(`${field} is required`)
  }
  let url
  try {
    url = new URL(String(value))
  } catch {
    throw new Error(`${field} must be an absolute URL`)
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error(`${field} must use http or https`)
  }
  return String(value)
}

export function validateRegistry(data) {
  const errors = []
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['registry must be an object']
  }
  if (data.schema_version !== 1) {
    errors.push('schema_version must be 1')
  }
  if (!Array.isArray(data.organizations) || data.organizations.length === 0) {
    errors.push('organizations must be a non-empty array')
  }
  const orgIds = new Set()
  for (const org of data.organizations || []) {
    if (!org || typeof org !== 'object') {
      errors.push('organization must be an object')
      continue
    }
    if (!ID_RE.test(org.id || '')) {
      errors.push(`invalid organization id: ${org.id}`)
    }
    if (orgIds.has(org.id)) {
      errors.push(`duplicate organization id: ${org.id}`)
    }
    orgIds.add(org.id)
    if (typeof org.name !== 'string' || !org.name.trim()) {
      errors.push(`organization ${org.id} needs a name`)
    }
    if (typeof org.kind !== 'string' || !org.kind.trim()) {
      errors.push(`organization ${org.id} needs a kind`)
    }
    for (const key of Object.keys(org)) {
      if (!['id', 'name', 'kind', 'home_url', 'properties'].includes(key)) {
        errors.push(`organization ${org.id} has unknown field ${key}`)
      }
    }
    try {
      validateUrl(org.home_url, `organization ${org.id}.home_url`)
    } catch (e) {
      errors.push(e.message)
    }
    if (!Array.isArray(org.properties)) {
      errors.push(`organization ${org.id}.properties must be an array`)
      continue
    }
    const propIds = new Set()
    for (const prop of org.properties) {
      if (!prop || typeof prop !== 'object') {
        errors.push('property must be an object')
        continue
      }
      if (!ID_RE.test(prop.id || '')) {
        errors.push(`invalid property id: ${prop.id}`)
      }
      if (propIds.has(prop.id)) {
        errors.push(`duplicate property id ${prop.id} in ${org.id}`)
      }
      propIds.add(prop.id)
      if (typeof prop.name !== 'string' || !prop.name.trim()) {
        errors.push(`property ${prop.id} needs a name`)
      }
      if (typeof prop.type !== 'string' || !prop.type.trim()) {
        errors.push(`property ${prop.id} needs a type`)
      }
      if (typeof prop.status !== 'string' || !prop.status.trim()) {
        errors.push(`property ${prop.id} needs a status`)
      }
      for (const key of Object.keys(prop)) {
        if (!['id', 'name', 'type', 'url', 'repo', 'domain', 'status'].includes(key)) {
          errors.push(`property ${prop.id} has unknown field ${key}`)
        }
      }
      try {
        validateUrl(prop.url, `property ${prop.id}.url`)
      } catch (e) {
        errors.push(e.message)
      }
    }
  }
  return errors
}

export function loadRegistry(file = registryPath()) {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const errors = validateRegistry(data)
  if (errors.length) {
    throw new Error(`invalid registry:\n- ${errors.join('\n- ')}`)
  }
  return data
}

export function saveRegistry(
  data,
  file = registryPath(),
  event = null,
  eventFile = join(dirname(file), 'sync-events.jsonl')
) {
  const errors = validateRegistry(data)
  if (errors.length) {
    throw new Error(`invalid registry:\n- ${errors.join('\n- ')}`)
  }
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o644 })
  renameSync(tmp, file)
  if (event) {
    mkdirSync(dirname(eventFile), { recursive: true })
    appendFileSync(
      eventFile,
      `${JSON.stringify({ ...event, id: randomUUID(), at: new Date().toISOString() })}\n`
    )
  }
}

export function listOrganizations(data) {
  return data.organizations
}

export function showOrganization(data, id) {
  const org = data.organizations.find((o) => o.id === id)
  if (!org) {
    throw new Error(`organization not found: ${id}`)
  }
  return org
}

export function createOrganization(data, input) {
  if (data.organizations.some((o) => o.id === input.id)) {
    throw new Error(`organization already exists: ${input.id}`)
  }
  const org = {
    id: input.id,
    name: input.name,
    kind: input.kind || 'organization',
    ...(input.homeUrl || input.home_url
      ? { home_url: validateUrl(input.homeUrl || input.home_url, 'home_url', { optional: false }) }
      : {}),
    properties: []
  }
  data.organizations.push(org)
  return org
}

export function updateOrganization(data, id, changes) {
  const org = showOrganization(data, id)
  for (const field of ['name', 'kind']) {
    if (changes[field] !== undefined) {
      if (typeof changes[field] !== 'string' || !changes[field].trim()) {
        throw new Error(`${field} must be non-empty`)
      }
      org[field] = changes[field]
    }
  }
  if (changes.homeUrl !== undefined || changes.home_url !== undefined) {
    const value = changes.homeUrl ?? changes.home_url
    org.home_url =
      value === null || value === '' ? null : validateUrl(value, 'home_url', { optional: false })
  }
  return org
}

export function addProperty(data, orgId, input) {
  const org = showOrganization(data, orgId)
  if (org.properties.some((p) => p.id === input.id)) {
    throw new Error(`property already exists: ${input.id}`)
  }
  const prop = {
    id: input.id,
    name: input.name,
    type: input.type,
    url: validateUrl(input.url, 'url'),
    repo: input.repo ?? null,
    domain: input.domain ?? null,
    status: input.status || 'active'
  }
  org.properties.push(prop)
  return prop
}

export function updateProperty(data, orgId, propId, changes) {
  const org = showOrganization(data, orgId)
  const prop = org.properties.find((p) => p.id === propId)
  if (!prop) {
    throw new Error(`property not found: ${propId}`)
  }
  for (const field of ['name', 'type', 'repo', 'domain', 'status']) {
    if (changes[field] !== undefined) {
      if (
        (field === 'name' || field === 'type' || field === 'status') &&
        (typeof changes[field] !== 'string' || !changes[field].trim())
      ) {
        throw new Error(`${field} must be non-empty`)
      }
      prop[field] = changes[field] === '' ? null : changes[field]
    }
  }
  if (changes.url !== undefined) {
    prop.url =
      changes.url === null || changes.url === ''
        ? null
        : validateUrl(changes.url, 'url', { optional: false })
  }
  return prop
}

export function exportEcosystem(data) {
  return {
    schema_version: 1,
    generated_from: 'epsilon-records/epsilonkit organizations/rsi.json',
    organizations: data.organizations
  }
}

export function logEvent(file, event) {
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(
    file,
    `${JSON.stringify({ ...event, id: randomUUID(), at: new Date().toISOString() })}\n`
  )
}

export function mutate(file, fn, eventType) {
  const data = loadRegistry(file)
  const result = fn(data)
  saveRegistry(data, file, { type: eventType, subject: result, registry: 'organizations/rsi.json' })
  return result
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
  const file = registryPath()
  const flags = parseFlags(rest)
  const positional = rest.filter(
    (a, i) =>
      !a.startsWith('--') &&
      !(
        i > 0 &&
        rest[i - 1].startsWith('--') &&
        !rest[i - 1].includes('=') &&
        rest[i - 1] !== '--json'
      )
  )
  let result
  switch (command) {
    case 'validate': {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      const errors = validateRegistry(data)
      if (errors.length) {
        console.error(errors.join('\n'))
        process.exit(1)
      }
      result = { ok: true, organizations: data.organizations.length }
      break
    }
    case 'list':
      result = listOrganizations(loadRegistry(file))
      break
    case 'show':
      result = showOrganization(loadRegistry(file), positional[0])
      break
    case 'create':
      result = mutate(
        file,
        (d) =>
          createOrganization(d, {
            id: positional[0] || flags.id,
            name: flags.name,
            kind: flags.kind,
            homeUrl: flags.homeUrl
          }),
        'organization.created'
      )
      break
    case 'update':
      result = mutate(
        file,
        (d) => updateOrganization(d, positional[0] || flags.id, flags),
        'organization.updated'
      )
      break
    case 'add-property':
      result = mutate(
        file,
        (d) =>
          addProperty(d, positional[0] || flags.org, {
            id: positional[1] || flags.id,
            name: flags.name,
            type: flags.type,
            url: flags.url,
            repo: flags.repo,
            domain: flags.domain,
            status: flags.status
          }),
        'property.created'
      )
      break
    case 'update-property':
      result = mutate(
        file,
        (d) => updateProperty(d, positional[0] || flags.org, positional[1] || flags.id, flags),
        'property.updated'
      )
      break
    case 'export':
      result = exportEcosystem(loadRegistry(file))
      break
    default:
      console.error(
        'Usage: registry.mjs <validate|list|show|create|update|add-property|update-property|export> ...'
      )
      process.exit(1)
  }
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2))
}
