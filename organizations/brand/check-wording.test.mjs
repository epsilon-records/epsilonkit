import test from 'node:test'
import assert from 'node:assert/strict'
import { findInDiff, isMoneyCredit } from './check-wording.mjs'

test('flags money and usage, and leaves people, cards and flow control alone', () => {
  for (const line of [
    'You have 9 credits left',
    'AI credits remaining',
    'Buy credits',
    'one reset credit'
  ]) {
    assert.equal(isMoneyCredit(line), true, line)
  }
  for (const line of [
    'Producer credits',
    'Pay by credit card',
    'grantCredit(bytes)',
    'give credit'
  ]) {
    assert.equal(isMoneyCredit(line), false, line)
  }
  assert.equal(isMoneyCredit('Your credits', 'strict'), true)
  assert.equal(isMoneyCredit("code: 'insufficient_credits' // wording-ok: API name"), false)
})

test('reports the file and line of added lines only', () => {
  const diff = [
    'diff --git a/a.md b/a.md',
    '--- a/a.md',
    '+++ b/a.md',
    '@@ -3 +3,2 @@',
    '-5 credits',
    '+fine',
    '+5 credits',
    'diff --git a/wording.md b/wording.md',
    '--- a/wording.md',
    '+++ b/wording.md',
    '@@ -1 +1 @@',
    '+5 credits'
  ].join('\n')
  assert.deepEqual(findInDiff(diff), [{ file: 'a.md', line: 4 }])
})
