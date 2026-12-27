// Regression check for EPSILON-1130: every image a published docs page asks the
// browser to load must come back as an image. Run against a preview or the live
// site: `pnpm check:images https://docs.epsilon.codes`.
const base = (process.argv[2] ?? process.env.DOCS_BASE_URL ?? '').replace(/\/$/, '')
if (!base) {
  console.error('Usage: node scripts/check-live-images.mjs <site url>')
  process.exit(2)
}

const decode = (value) => value.replaceAll('&amp;', '&')

async function pagePaths() {
  const res = await fetch(`${base}/docs/sitemap.xml`)
  if (!res.ok) {
    throw new Error(`/docs/sitemap.xml returned ${res.status}`)
  }
  const xml = await res.text()
  // Why: the sitemap lists the canonical host; test the same paths on the host given.
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)
}

function imageUrls(html) {
  const urls = new Set()
  for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
    const src = tag[0].match(/\ssrc="([^"]+)"/)
    if (src) {
      urls.add(decode(src[1]))
    }
    const srcSet = tag[0].match(/\ssrcset="([^"]+)"/i)
    if (srcSet) {
      for (const candidate of decode(srcSet[1]).split(',')) {
        urls.add(candidate.trim().split(/\s+/)[0])
      }
    }
  }
  return [...urls].filter((url) => url && !url.startsWith('data:'))
}

const paths = await pagePaths()
const failures = []
const seen = new Map()
let imageCount = 0

for (const path of paths) {
  const res = await fetch(`${base}${path}`)
  if (!res.ok) {
    failures.push(`${path}: page returned ${res.status}`)
    continue
  }
  for (const url of imageUrls(await res.text())) {
    const absolute = new URL(url, `${base}${path}`).href
    if (!seen.has(absolute)) {
      const img = await fetch(absolute)
      const type = img.headers.get('content-type') ?? ''
      seen.set(absolute, img.ok && type.startsWith('image/') ? null : `${img.status} ${type}`)
      imageCount += 1
    }
    const problem = seen.get(absolute)
    if (problem) {
      failures.push(`${path}: ${url} -> ${problem}`)
    }
  }
}

if (failures.length > 0) {
  console.error(`Broken images (${failures.length}):\n${failures.join('\n')}`)
  process.exit(1)
}
console.log(`Images OK: ${imageCount} images on ${paths.length} pages at ${base}`)
