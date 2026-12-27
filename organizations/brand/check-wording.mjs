#!/usr/bin/env node
// Copied into each repository: finds "credit(s)" used for money or usage in added lines (organizations/policies/wording.md).
// Usage: git diff -U0 <base> HEAD | node check-wording.mjs [money|strict] [--warn]
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const ALLOWED = /credit[ _-]?cards?|(?:footer|brand|epsilon|across)[-_]credit\b/gi
const OTHER_SENSES =
  /humans\.txt|credit (?:the|you|it)\b|(?:give|gives|giving|due|extra|much|partial|carry) credit|credited (?:to|on|in|as)\b|accredit|discredit/i
const MONEY = [
  /\b(?:insufficient|awaiting|not enough|out of|low on|no|free|prepaid|pre-paid|paid|bought|buy|purchased?|spend|spent|unspent|remaining|monthly|weekly|granted|reset|api|usage|ai|build|deploy|more|tokens? or|epsilon|audiokit|copilot|codex|available)[ _-]credits?\b/i,
  /(?:\d[\d,.]*|\{\w+\}|\$\{[^}]+\})[ _-]credits?\b/i,
  /\bcredits?[ _-](?:packs?|balance|ledger|lots?|unit|limit|usage|held|charged|remaining|left|available|a month|per|each|rates?|expire|is \$|are \$|cost)\b/i,
  /\bcredits?_\d+|\/v\d\/(?:internal\/)?credits\b/i,
  /(?:priced|charged|paid|pay|balance|spends?|costs?)\b[^.]{0,30}\bcredits?\b/i
]
const OWN_FILES = /(?:^|\/)(?:wording\.md|check-wording(?:\.test)?\.mjs)$/

// `money` suits repositories where people are credited on music; `strict` suits the rest.
export function isMoneyCredit(line, mode = 'money') {
  const text = line.replace(ALLOWED, '')
  if (!/credit/i.test(text) || line.includes('wording-ok:')) {
    return false
  }
  return mode === 'strict' ? !OTHER_SENSES.test(text) : MONEY.some((pattern) => pattern.test(text))
}

export function findInDiff(diff, mode = 'money') {
  const found = []
  let file = ''
  let line = 0
  let inHeader = true
  for (const row of diff.split('\n')) {
    if (row.startsWith('diff --git ')) {
      inHeader = true
    } else if (row.startsWith('@@')) {
      inHeader = false
      line = Number(/\+(\d+)/.exec(row)[1])
    } else if (inHeader) {
      if (row.startsWith('+++ ')) {
        file = row.slice(4).replace(/^b\//, '')
      }
    } else if (row.startsWith('+')) {
      if (!OWN_FILES.test(file) && isMoneyCredit(row.slice(1), mode)) {
        found.push({ file, line })
      }
      line++
    }
  }
  return found
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const warn = args.includes('--warn')
  const found = findInDiff(readFileSync(0, 'utf8'), args.includes('strict') ? 'strict' : 'money')
  for (const { file, line } of found) {
    console.log(
      `::${warn ? 'warning' : 'error'} file=${file},line=${line}::Do not call money or usage "credits". Say dollars or usage. See the wording policy.`
    )
  }
  if (found.length && !warn) {
    process.exitCode = 1
  }
}
