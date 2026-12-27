#!/usr/bin/env node
// Takes light and dark screenshots of a running docs site, desktop and mobile.
// Usage: node preview-screenshots.mjs <base-url> <output-folder>
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'

// Why: Playwright is installed outside the site's lockfile (CI only), so it is
// resolved from PLAYWRIGHT_MODULE_DIR instead of this package.
const require = createRequire(`${process.env.PLAYWRIGHT_MODULE_DIR ?? process.cwd()}/`)
const { chromium } = require('playwright')

const [base, out] = process.argv.slice(2)
if (!base || !out) {
  console.error('usage: preview-screenshots.mjs <base-url> <output-folder>')
  process.exit(2)
}
mkdirSync(out, { recursive: true })

const pages = [
  ['home', '/docs'],
  ['config-file', '/docs/model/epsilon-yaml'],
  ['cli', '/docs/cli/overview']
]
const sizes = [
  ['desktop', 1440, 900],
  ['mobile', 390, 844]
]

const browser = await chromium.launch()
let failed = false
for (const theme of ['light', 'dark']) {
  for (const [tag, width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height } })
    if (theme === 'dark') {
      await context.addInitScript(() => localStorage.setItem('epsilon-docs-theme', 'dark'))
    }
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    for (const [name, path] of pages) {
      const response = await page.goto(base + path, { waitUntil: 'networkidle' })
      const applied = await page.evaluate(() => document.documentElement.dataset.theme)
      await page.screenshot({ path: `${out}/${name}-${theme}-${tag}.png` })
      const ok = response?.status() === 200 && applied === theme && errors.length === 0
      failed ||= !ok
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${path} ${theme} ${tag} status=${response?.status()} theme=${applied} errors=${errors.length}`)
      for (const error of errors.splice(0)) {
        console.log(`     ${error.slice(0, 200)}`)
      }
    }
    await context.close()
  }
}
await browser.close()
process.exit(failed ? 1 : 0)
