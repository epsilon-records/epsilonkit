#!/usr/bin/env node
// Syncs the Epsilon book (docs/book/src/*.md, mdBook source of truth) into the
// fumadocs site as MDX (docs/site/content/docs/book/), so it renders at
// /docs/book/... and ships in the site deploy. Run: pnpm book:sync — and
// commit the output: the site build consumes content/, not docs/book/src/.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, basename } from 'node:path'

const repoRoot = join(import.meta.dirname, '..', '..', '..')
const bookSrc = join(repoRoot, 'docs', 'book', 'src')
const outDir = join(repoRoot, 'docs', 'site', 'content', 'docs', 'book')
const ROUTE_PREFIX = '/docs/book'

function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!m) {
    return { meta: {}, body: text }
  }
  const meta = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^(\w[\w-]*):\s*(.*)$/)
    if (!kv) {
      continue
    }
    let v = kv[2].trim()
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) {
      v = v.slice(1, -1)
    }
    meta[kv[1]] = v
  }
  return { meta, body: text.slice(m[0].length) }
}

function readChapter(file) {
  const raw = readFileSync(join(bookSrc, file), 'utf8')
  const { meta, body } = parseFrontmatter(raw)
  if (!meta.title) {
    throw new Error(`${file}: missing front matter "title"`)
  }
  if (!meta.description) {
    throw new Error(`${file}: missing front matter "description"`)
  }
  if (meta.description.length < 40 || meta.description.length > 220) {
    throw new Error(
      `${file}: description must be 40-220 chars for the docs SEO gate ` +
        `(got ${meta.description.length})`
    )
  }
  return { file, meta, body }
}

function chapterOrder() {
  const summary = readFileSync(join(bookSrc, 'SUMMARY.md'), 'utf8')
  const files = []
  for (const m of summary.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)\s]*)?\)/g)) {
    if (!files.includes(m[1])) {
      files.push(m[1])
    }
  }
  const onDisk = readdirSync(bookSrc).filter((f) => f.endsWith('.md') && f !== 'SUMMARY.md')
  const missing = onDisk.filter((f) => !files.includes(f))
  if (missing.length) {
    throw new Error(`chapters not listed in SUMMARY.md: ${missing.join(', ')}`)
  }
  return files
}

// Rewrite book-relative links to site routes.
function rewriteLinks(body) {
  return body.replace(/\]\((?!https?:)([^)#\s]+\.md)(#[^)\s]*)?\)/g, (_all, target, anchor) => {
    const slug = basename(target).replace(/\.md$/, '')
    if (target.includes('../') || target.includes('docs/book/')) {
      return `](${ROUTE_PREFIX}/${slug === 'SUMMARY' ? '' : slug}${anchor ?? ''})`
    }
    return `](${ROUTE_PREFIX}/${slug === 'index' ? '' : slug}${anchor ?? ''})`
  })
}

function escapeMermaidSource(code) {
  // Embedded as a template literal in JSX: guard `${` and backticks.
  return code.replace(/\\/g, '\\\\').replace(/\$\{/g, '\\${').replace(/`/g, '\\`').trim()
}

function toMdx(ch) {
  let body = rewriteLinks(ch.body)
  let usedMermaid = false
  body = body.replace(/```mermaid\r?\n([\s\S]*?)```/g, (_all, code) => {
    usedMermaid = true
    return `<Mermaid\n  source={\`${escapeMermaidSource(code)}\`}\n/>`
  })
  const slug = ch.file.replace(/\.md$/, '')
  // Site front matter must be parseable two ways: real YAML *and* the docs
  // site's naive line regex (check-seo strips only outer quotes and counts
  // the rest literally). Emit oxfmt-stable quoting: single quotes, or double
  // when the value contains an apostrophe; a literal `"` or backslash would
  // need escaping, so those are rejected in title/description instead.
  const quote = (v, file) => {
    if (v.includes('"') || v.includes('\\')) {
      throw new Error(
        `${file}: title/description contains a double quote or backslash; rephrase — the docs SEO parser cannot count escaped forms honestly`
      )
    }
    return v.includes("'") ? `"${v}"` : `'${v}'`
  }
  const fm = [
    '---',
    `title: ${quote(ch.meta.title, ch.file)}`,
    `description: ${quote(ch.meta.description, ch.file)}`,
    '---',
    ''
  ].join('\n')
  const imp = usedMermaid ? `import { Mermaid } from '@/components/docs/Mermaid'\n\n` : ''
  // First heading of each chapter is the H1; fumadocs renders front-matter
  // titles separately, so drop the duplicate H1 (and any leading blanks).
  body = body.replace(/^\s*# [^\n]*\n/, '')
  return { slug, content: `${fm}\n${imp}${body.trimStart()}` }
}

function writeMetaJson(order) {
  const pages = ['index', 'foreword', 'conventions']
  const dividerFor = (slug) => {
    if (/^0[1-3]-/.test(slug)) {
      return 'Part I — The Case'
    }
    if (/^0[4-8]-/.test(slug)) {
      return 'Part II — The Epsilon Method'
    }
    if (/^09-|^1[0-4]-/.test(slug)) {
      return 'Part III — EXP: Epsilon Extreme Programming'
    }
    if (/^1[5-8]-/.test(slug)) {
      return 'Part IV — Epsilon Patterns'
    }
    if (/^(19|2[0-2])/.test(slug)) {
      return 'Part V — Case Studies'
    }
    if (slug.startsWith('appendix')) {
      return 'Appendices'
    }
    return null
  }
  for (const file of order.slice(3)) {
    const slug = file.replace(/\.md$/, '')
    const div = dividerFor(slug)
    if (div && !pages.includes(`---${div}---`)) {
      pages.push(`---${div}---`)
    }
    pages.push(slug)
  }
  const meta = {
    title: 'The Epsilon Book',
    description: 'Epsilon: The Method, the Discipline, and the Patterns — preprint v0.1.0.',
    pages
  }
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`)
}

const order = chapterOrder()
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })
let mermaidCount = 0
for (const file of order) {
  const ch = readChapter(file)
  const { slug, content } = toMdx(ch)
  mermaidCount += (content.match(/<Mermaid/g) ?? []).length
  writeFileSync(join(outDir, `${slug}.mdx`), content)
}
writeMetaJson(order)
console.log(
  `Synced ${order.length} chapters -> docs/site/content/docs/book ` +
    `(${mermaidCount} Mermaid diagrams)`
)
