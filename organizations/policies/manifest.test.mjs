import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DIR, loadManifest, setChannel, setPolicy, validateManifest } from './manifest.mjs'

test('company policy manifest is valid and lists the HR policy and channels', () => {
  const manifest = loadManifest()
  assert.deepEqual(validateManifest(manifest), [])
  assert.equal(manifest.channels.email, true)
  assert.equal(manifest.channels.slack, true)
  assert.ok(
    manifest.policies.some((p) => p.id === 'hr-policy' && p.path === 'hr.md' && p.version === 4)
  )
  assert.ok(
    manifest.policies.every((p) => p.version >= 1 && ['active', 'draft'].includes(p.status))
  )
})

test('manifest versions and statuses match policy frontmatter', () => {
  for (const policy of loadManifest().policies) {
    const text = readFileSync(join(DIR, policy.path), 'utf8')
    assert.match(
      text,
      new RegExp(`^version: ${policy.version}$`, 'm'),
      `${policy.id} version drift`
    )
    assert.match(text, new RegExp(`^status: ${policy.status}$`, 'm'), `${policy.id} status drift`)
  }
})

test('invalid manifests are rejected', () => {
  assert.ok(validateManifest({ schema_version: 2, policies: [] }).length > 0)
  assert.ok(
    validateManifest(
      {
        schema_version: 1,
        id: 'x',
        title: 'x',
        owner: 'x',
        effective_date: '2026-12-23',
        channels: {},
        policies: [{ id: 'a', title: 'a', path: 'missing.md', version: 1, status: 'active' }]
      },
      { fileExists: () => false }
    ).some((e) => e.includes('missing'))
  )
  assert.ok(
    validateManifest({
      schema_version: 1,
      id: 'x',
      title: 'x',
      owner: 'x',
      effective_date: '2026-12-23',
      channels: { email: 'yes' },
      policies: []
    }).some((e) => e.includes('boolean'))
  )
})

test('setPolicy and setChannel edit the manifest in place', () => {
  const manifest = loadManifest()
  setPolicy(manifest, {
    id: 'example-policy',
    title: 'Example policy',
    path: 'hr.md',
    version: 1,
    status: 'active'
  })
  assert.ok(manifest.policies.some((p) => p.id === 'example-policy'))
  setChannel(manifest, 'slack', false)
  assert.equal(manifest.channels.slack, false)
  assert.deepEqual(validateManifest(manifest), [])
})
