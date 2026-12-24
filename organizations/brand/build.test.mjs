import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const FILES = ['build.mjs', 'tokens.json', 'tokens.css']

function copyKit(t) {
  const dir = mkdtempSync(join(tmpdir(), 'brand-kit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of FILES) {
    cpSync(join(import.meta.dirname, file), join(dir, file))
  }
  return dir
}

function build(dir, ...args) {
  return spawnSync(process.execPath, [join(dir, 'build.mjs'), ...args], { encoding: 'utf8' })
}

// Rebuilds tokens.css so the check can fail only on the edited value, not on a stale file.
function checkWithTokens(dir, edit) {
  const path = join(dir, 'tokens.json')
  const tokens = JSON.parse(readFileSync(path, 'utf8'))
  edit(tokens)
  writeFileSync(path, JSON.stringify(tokens))
  build(dir)
  return build(dir, '--check')
}

test('the committed brand files pass the check', (t) => {
  const result = build(copyKit(t), '--check')
  assert.equal(result.stderr, '')
  assert.equal(result.status, 0)
})

test('a stale tokens.css fails the check', (t) => {
  const dir = copyKit(t)
  appendFileSync(join(dir, 'tokens.css'), '/* edited by hand */\n')
  const result = build(dir, '--check')
  assert.equal(result.status, 1)
  assert.equal(result.stderr, 'tokens.css is stale: run build.mjs\n')
})

test('a colour pair under 4.5:1 fails the check', (t) => {
  const result = checkWithTokens(copyKit(t), (tokens) => {
    tokens.base.ok.$value = '#777777'
  })
  assert.equal(result.status, 1)
  assert.equal(result.stderr, 'contrast 4.48 < 4.5: light ok on surface\n')
})

test('two product accents that look alike fail the check', (t) => {
  const result = checkWithTokens(copyKit(t), (tokens) => {
    tokens.products.offsuit.accent = '#c6f433'
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /^accents too alike \(0\.\d{3} < 0\.11\): #c6f432 and #c6f433\n$/)
})
