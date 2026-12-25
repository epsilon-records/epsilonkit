#!/usr/bin/env node
// Exports the Epsilon book from docs/book/src to print-ready artifacts:
//   node docs/book/export.mjs            -> PDF (+ EPUB when pandoc exists)
//   node docs/book/export.mjs --pdf-only
//   node docs/book/export.mjs --epub-only
// Requires mdbook on PATH (or MDBOOK=/path/to/mdbook) and a headless Chromium
// for the PDF (BOOK_CHROME=/path/to/chrome to override; otherwise common
// system paths and the Playwright browser cache are scanned). Output lands in
// docs/book/dist/ which is gitignored; release artifacts are attached to the
// epsilon-book-* GitHub releases by .github/workflows/book.yml, never
// committed. See docs/book/README.md and Appendix D.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'

const here = import.meta.dirname
const bookRoot = here
const srcDir = join(bookRoot, 'src')
const distDir = join(bookRoot, 'dist')
const htmlDir = join(bookRoot, 'book')

const argv = process.argv.slice(2)
const wantPdf = !argv.includes('--epub-only')
const wantEpub = !argv.includes('--pdf-only')

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', ...opts })
}

function which(candidates) {
  for (const c of candidates) {
    if (c && existsSync(c)) {
      return c
    }
    try {
      run('sh', ['-c', `command -v ${c}`])
      return run('sh', ['-c', `command -v ${c}`]).trim()
    } catch {
      /* keep looking */
    }
  }
  return null
}

function findMdbook() {
  const found = which([process.env.MDBOOK, 'mdbook', '/tmp/mdbook'])
  if (!found) {
    console.error(
      'mdbook not found. Install: cargo install --locked mdbook (or brew install mdbook), or set MDBOOK=/path/to/mdbook'
    )
    process.exit(1)
  }
  return found
}

function findChrome() {
  const env = process.env.BOOK_CHROME
  if (env && existsSync(env)) {
    return env
  }
  const named = which([
    'google-chrome-stable',
    'google-chrome',
    'chromium',
    'chromium-browser',
    'chrome'
  ])
  if (named) {
    return named
  }
  // Playwright's cache: newest chromium wins.
  const pwRoot = join(homedir(), '.cache', 'ms-playwright')
  if (existsSync(pwRoot)) {
    const dirs = readdirSync(pwRoot)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .toReversed()
    for (const d of dirs) {
      for (const sub of [
        'chrome-linux64/chrome',
        'chrome-linux/chrome',
        'chrome-mac/Chromium.app/Contents/MacOS/Chromium'
      ]) {
        const p = join(pwRoot, d, sub)
        if (existsSync(p)) {
          return p
        }
      }
    }
  }
  return null
}

function chapterOrder() {
  const summary = readFileSync(join(srcDir, 'SUMMARY.md'), 'utf8')
  const files = []
  for (const m of summary.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)\s]*)?\)/g)) {
    if (!files.includes(m[1])) {
      files.push(m[1])
    }
  }
  return files
}

function buildHtml(mdbook) {
  run(mdbook, ['build'], { cwd: bookRoot, stdio: 'inherit' })
}

// mdBook emits one html per chapter; stitch <main> bodies into a single
// printable page with chapter starts and a print stylesheet.
function printableHtml() {
  const order = chapterOrder()
  const sections = []
  let css = ''
  for (const file of order) {
    const htmlPath = join(htmlDir, file.replace(/\.md$/, '.html'))
    if (!existsSync(htmlPath)) {
      continue
    }
    const raw = readFileSync(htmlPath, 'utf8')
    if (!css) {
      const styles = raw.match(/<link rel="stylesheet" href="([^"]+)"/g) ?? []
      for (const link of styles) {
        const href = link.match(/href="([^"]+)"/)[1]
        if (href.startsWith('http')) {
          continue
        }
        const cssPath = join(htmlDir, href)
        if (existsSync(cssPath)) {
          css += `\n/* ${href} */\n${readFileSync(cssPath, 'utf8')}`
        }
      }
    }
    const main = raw.match(/<main[^>]*>([\s\S]*?)<\/main>/)
    if (main) {
      sections.push(`<section class="book-chapter">${main[1]}</section>`)
    }
  }
  const printCss = `
    @page { size: A4; margin: 18mm 16mm; }
    .book-chapter { page-break-before: always; }
    .book-chapter:first-of-type { page-break-before: avoid; }
    pre, table, svg { break-inside: avoid; }
    body { max-width: none !important; }
    #menu-bar, .nav-wrapper, #TOC, .left-nav, .right-nav,
    .chapter-nav, .footer, #language-picker-select, .mobile-nav { display: none !important; }
    #page-wrapper { display: block !important; }
    .page-content, main { max-width: 100% !important; margin: 0 !important; padding: 0 !important; }
  `
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>Epsilon — preprint</title><style>${css}${printCss}</style></head>
<body class="light"><div id="page-wrapper"><div id="content"><main>${sections.join('\n')}</main></div></div></div>
<script>
(function () {
  var nodes = [];
  document.querySelectorAll('code.language-mermaid').forEach(function (code) {
    var holder = document.createElement('div');
    holder.className = 'mermaid';
    holder.textContent = code.textContent;
    (code.closest('pre') || code).replaceWith(holder);
    nodes.push(holder);
  });
  if (!nodes.length) return;
  var s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';
  s.onload = function () {
    mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose' });
    mermaid.run({ nodes: nodes });
  };
  document.head.appendChild(s);
})();
</script></body></html>`
}

function checkDiagrams(chrome, printPath) {
  // Render the stitched page and fail if any Mermaid block shows its error
  // state, so diagram syntax breaks the export, not just the reader's eye.
  const dom = run(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--virtual-time-budget=25000',
      '--dump-dom',
      `file://${printPath}`
    ],
    { encoding: 'utf8' }
  )
  const processed = (dom.match(/class="mermaid"[^>]*data-processed="true"/g) ?? []).length
  const errors = (dom.match(/aria-roledescription="error"/g) ?? []).length
  if (errors > 0) {
    console.error(
      `Mermaid render failed for ${errors} diagram(s) (of ${processed} processed). Fix the fence syntax; see docs/book/README.md.`
    )
    process.exit(1)
  }
  console.log(`Mermaid: ${processed} diagrams rendered cleanly.`)
}

function makePdf(chrome) {
  mkdirSync(distDir, { recursive: true })
  const printPath = join(distDir, 'print.html')
  writeFileSync(printPath, printableHtml())
  checkDiagrams(chrome, printPath)
  const pdfPath = join(distDir, 'epsilon-book.pdf')
  run(
    chrome,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--virtual-time-budget=25000',
      '--run-all-compositor-stages-before-draw',
      '--no-pdf-header-footer',
      `--print-to-pdf=${pdfPath}`,
      `file://${printPath}`
    ],
    { stdio: 'inherit' }
  )
  if (!existsSync(pdfPath) || statSync(pdfPath).size < 50_000) {
    console.error('PDF export produced no usable artifact')
    process.exit(1)
  }
  console.log(`PDF: ${pdfPath} (${Math.round(statSync(pdfPath).size / 1024)} KB)`)
}

function makeEpub() {
  let pandoc
  try {
    pandoc = run('sh', ['-c', 'command -v pandoc']).trim()
  } catch {
    pandoc = null
  }
  if (!pandoc) {
    console.warn(
      'pandoc not found; skipping EPUB. Install pandoc (>=3.1) to emit dist/epsilon-book.epub.'
    )
    return
  }
  mkdirSync(distDir, { recursive: true })
  const ver = /pandoc (\d+)\.(\d+)/.exec(run(pandoc, ['--version'])) ?? []
  const modern = Number(ver[1]) > 3 || (Number(ver[1]) === 3 && Number(ver[2]) >= 7)
  const chapterFlag = modern ? '--split-level=1' : '--epub-chapter-level=1'
  const inputs = chapterOrder()
    .map((f) => join(srcDir, f))
    .filter((p) => basename(p) !== 'SUMMARY.md')
  run(
    pandoc,
    [
      '-s',
      '--toc',
      '--toc-depth=2',
      chapterFlag,
      '--metadata',
      'title=Epsilon: The Method, the Discipline, and the Patterns',
      '--metadata',
      'author=Nate Houk (owner); written for him via Pepper Quill',
      '--metadata',
      'rights=CC BY 4.0 (prose); MITNC-1.0 (code)',
      '-o',
      join(distDir, 'epsilon-book.epub'),
      ...inputs
    ],
    { stdio: 'inherit' }
  )
  console.log(`EPUB: ${join(distDir, 'epsilon-book.epub')}`)
}

if (wantPdf) {
  buildHtml(findMdbook())
  const chrome = findChrome()
  if (!chrome) {
    console.error(
      'No headless Chromium found. Set BOOK_CHROME=/path/to/chrome, install Chrome/Chromium, or run tests/e2e browser installs (Playwright cache is scanned).'
    )
    process.exit(1)
  }
  makePdf(chrome)
} else {
  if (!existsSync(htmlDir)) {
    buildHtml(findMdbook())
  }
}
if (wantEpub) {
  makeEpub()
}
