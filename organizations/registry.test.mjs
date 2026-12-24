import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_REGISTRY,
  addProperty,
  createOrganization,
  exportEcosystem,
  loadRegistry,
  saveRegistry,
  updateOrganization,
  updateProperty,
  validateRegistry
} from './registry.mjs'

const seed = () => ({
  schema_version: 1,
  organizations: [
    {
      id: 'rsi',
      name: 'RSI',
      kind: 'organization',
      home_url: 'https://madebyepsilon.com/',
      properties: []
    }
  ]
})

test('seed registry is valid and RSI has the madebyepsilon home_url', () => {
  const data = loadRegistry(DEFAULT_REGISTRY)
  assert.deepEqual(validateRegistry(data), [])
  assert.equal(data.organizations[0].id, 'rsi')
  assert.equal(data.organizations[0].home_url, 'https://madebyepsilon.com/')
  assert.ok(data.organizations[0].properties.some((p) => p.id === 'epsilon-kit'))
})

test('invalid ids, duplicates, bad urls and unknown fields are rejected', () => {
  const data = seed()
  createOrganization(data, {
    id: 'acme-labs',
    name: 'Acme Labs',
    kind: 'team',
    homeUrl: 'https://acme.example/'
  })
  assert.deepEqual(validateRegistry(data), [])
  assert.throws(() =>
    createOrganization(data, { id: 'acme-labs', name: 'Again', homeUrl: 'https://acme.example/' })
  )
  assert.throws(() =>
    createOrganization(data, { id: 'other-lab', name: 'Other', homeUrl: 'javascript:alert(1)' })
  )
  data.organizations[0].extra = true
  assert.notDeepEqual(validateRegistry(data), [])
})

test('create and update org/property persist and append audit events', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ek-org-'))
  try {
    const file = join(dir, 'rsi.json')
    writeFileSync(file, JSON.stringify(seed()))
    const data = loadRegistry(file)
    createOrganization(data, {
      id: 'acme-labs',
      name: 'Acme Labs',
      kind: 'team',
      homeUrl: 'https://acme.example/'
    })
    addProperty(data, 'acme-labs', {
      id: 'acme-kit',
      name: 'AcmeKit',
      type: 'api',
      url: 'https://acme.example/kit',
      repo: 'acme/acme-kit',
      domain: 'acme.example',
      status: 'active'
    })
    updateOrganization(data, 'acme-labs', { homeUrl: 'https://madebyepsilon.com/acme/' })
    updateProperty(data, 'acme-labs', 'acme-kit', { status: 'prelaunch' })
    saveRegistry(
      data,
      file,
      { type: 'organization.updated', subject: { id: 'acme-labs' } },
      join(dir, 'sync-events.jsonl')
    )
    const saved = loadRegistry(file)
    assert.equal(saved.organizations[1].home_url, 'https://madebyepsilon.com/acme/')
    assert.equal(saved.organizations[1].properties[0].status, 'prelaunch')
    const events = readFileSync(join(dir, 'sync-events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
    assert.equal(events.at(-1).type, 'organization.updated')
    assert.ok(events.at(-1).id && events.at(-1).at)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('export produced for madebyepsilon contains RSI and its properties', () => {
  const out = exportEcosystem(loadRegistry(DEFAULT_REGISTRY))
  assert.equal(out.schema_version, 1)
  assert.equal(out.organizations[0].home_url, 'https://madebyepsilon.com/')
  assert.ok(out.organizations[0].properties.length > 10)
})
