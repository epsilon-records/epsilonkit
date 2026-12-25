import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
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
    tokens.dark.danger.$value = '#777777'
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /^contrast 3\.\d\d < 4\.5: dark danger on surface$/m)
})

test('the values from 1.0.0 fail on the page ground and the soft fill', (t) => {
  const result = checkWithTokens(copyKit(t), (tokens) => {
    tokens.base.ok.$value = '#1c7a43'
    delete tokens.dark['accent-soft']
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /contrast 4\.08 < 4\.5: epsilonkit: light ok on bg\n/)
  assert.match(result.stderr, /contrast 4\.16 < 4\.5: audiokit: light ok on accent-soft\n/)
  assert.match(result.stderr, /contrast 1\.17 < 4\.5: audiokit: dark text on accent-soft\n/)
})

test('two product accents that look alike fail the check', (t) => {
  const result = checkWithTokens(copyKit(t), (tokens) => {
    tokens.products.offsuit.accent = '#c6f433'
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /^accents too alike \(0\.\d{3} < 0\.11\): #c6f432 and #c6f433\n$/)
})

function checkSite(t, { css, lock }) {
  const dir = mkdtempSync(join(tmpdir(), 'brand-site-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'tokens.css'), css)
  writeFileSync(join(dir, 'tokens.lock.json'), JSON.stringify(lock))
  const script = join(import.meta.dirname, 'check-tokens.mjs')
  return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' })
}

test("a site's tokens.css must match its record", (t) => {
  const css = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8')
  const lock = {
    version: JSON.parse(readFileSync(join(import.meta.dirname, 'tokens.json'), 'utf8')).version,
    commit: 'a'.repeat(40),
    sha256: createHash('sha256').update(css).digest('hex')
  }
  assert.equal(checkSite(t, { css, lock }).status, 0)
  const failures = [
    [{ css: `${css}\n`, lock }, /has SHA-256/],
    [{ css, lock: { ...lock, version: '0.0.1' } }, /records 0\.0\.1/],
    [{ css, lock: { ...lock, commit: 'main' } }, /commit is missing or malformed/],
    [{ css, lock: null }, /not a record/]
  ]
  for (const [site, message] of failures) {
    const result = checkSite(t, site)
    assert.equal(result.status, 1)
    assert.match(result.stderr, message)
  }
})
