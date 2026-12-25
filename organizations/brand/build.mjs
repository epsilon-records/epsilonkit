#!/usr/bin/env node
// Generates tokens.css from tokens.json. `--check` fails if tokens.css is stale
// a colour pair misses its contrast floor, or two product accents look alike.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = import.meta.dirname
const t = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'))
const vars = (o, pad) =>
  Object.entries(o)
    .filter(([k]) => k[0] !== '$')
    .map(([n, v]) => `${pad}--${n}: ${v.$value};`)
    .join('\n')
const rule = (sel, body) => `  ${sel} {\n${body}\n  }\n`
let css = `/* Generated from tokens.json v${t.version}. Do not edit. */\n@layer tokens {\n`
css += rule(':root', `    color-scheme: light;\n${vars(t.base, '    ')}`)
css += rule(":root[data-theme='dark']", `    color-scheme: dark;\n${vars(t.dark, '    ')}`)
css += `  @media (prefers-color-scheme: dark) {\n${rule(":root[data-theme='system']", `    color-scheme: dark;\n${vars(t.dark, '    ')}`)}  }\n`
css += rule('[data-signal]', vars(t.signal.light, '    '))
css += rule(
  ":root[data-theme='dark'] [data-signal], [data-signal='dark']",
  vars(t.signal.dark, '    ')
)
css += `  @media (prefers-color-scheme: dark) {\n${rule(":root[data-theme='system'] [data-signal]", vars(t.signal.dark, '    '))}  }\n`
const zero = Object.entries(t.base)
  .filter(([, v]) => v.$type === 'duration')
  .map(([n]) => `    --${n}: 0ms;`)
  .join('\n')
css += `  @media (prefers-reduced-motion: reduce) {\n${rule(':root', zero)}  }\n`
for (const [p, v] of Object.entries(t.products)) {
  css += `  :root[data-product='${p}'] { --accent: ${v.accent};${v['on-accent'] ? ` --on-accent: ${v['on-accent']};` : ''} }\n`
}
css += '}\n'

// contrast
const rgb = (h) => {
  h = h.slice(1)
  if (h.length === 3) {
    h = [...h].map((c) => c + c).join('')
  }
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
}
const lum = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
const mix = (a, p, b) => a.map((v, i) => v * p + b[i] * (1 - p))
// Reads a token as the browser would, following var() and color-mix() for one theme and product.
const color = (value, mode, product) => {
  const ref = value.match(/^var\(--([\w-]+)\)$/)
  if (ref) {
    return token(ref[1], mode, product)
  }
  const mixed = value.match(/^color-mix\(in srgb, (\S+) (\d+)%, (\S+)\)$/)
  if (mixed) {
    const [, a, percent, b] = mixed
    return mix(color(a, mode, product), percent / 100, color(b, mode, product))
  }
  if (!/^#([\da-f]{3}|[\da-f]{6})$/i.test(value)) {
    throw new Error(`cannot check the contrast of ${value}`)
  }
  return rgb(value)
}
const token = (name, mode, product) => {
  const themed = mode === 'dark' ? t.dark[name] : undefined
  return color(product[name] ?? (themed ?? t.base[name]).$value, mode, product)
}
const B = (n) => rgb(t.base[n].$value),
  D = (n) => rgb(t.dark[n].$value)
const rows = []
const need = (name, a, b, min) => rows.push([name, ratio(a, b), min])
for (const [p, v] of Object.entries(t.products)) {
  const a = rgb(v.accent)
  need(`${p}: ink on accent`, rgb(v['on-accent'] ?? t.base['on-accent'].$value), a, 4.5)
  for (const mode of ['light', 'dark']) {
    const pair = (ink, ground) =>
      need(`${p}: ${mode} ${ink} on ${ground}`, token(ink, mode, v), token(ground, mode, v), 4.5)
    for (const ink of ['text', 'muted', 'ok', 'warn']) {
      for (const ground of ['bg', 'accent-soft', 'surface-2']) {
        pair(ink, ground)
      }
    }
    // --danger misses 4.5:1 on the soft fills, so README.md says not to use it there.
    pair('danger', 'bg')
  }
}
for (const n of ['ok', 'warn', 'danger']) {
  need(`light ${n} on surface`, B(n), B('surface'), 4.5)
  need(`dark ${n} on surface`, D(n), D('surface'), 4.5)
  need(`black on ${n}-fill`, [0, 0, 0], B(`${n}-fill`), 4.5)
}
need('dark muted on surface', D('muted'), D('surface'), 4.5)
for (const m of ['light', 'dark']) {
  for (const n of ['text', 'lime', 'cyan', 'pink']) {
    need(
      `signal ${m} ${n}`,
      rgb(t.signal[m][`signal-${n}`].$value),
      rgb(t.signal[m]['signal-ground'].$value),
      4.5
    )
  }
}
const bad = rows.filter((r) => r[1] < r[2])

// distinctness: different accents stay at least 0.11 apart in OKLab
const lab = (c) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}
const accents = [...new Set(Object.values(t.products).map((v) => v.accent))]
const near = accents
  .flatMap((a, i) =>
    accents
      .slice(i + 1)
      .map((b) => [a, b, Math.hypot(...lab(rgb(a)).map((v, k) => v - lab(rgb(b))[k]))])
  )
  .sort((x, y) => x[2] - y[2])
const alike = near.filter((n) => n[2] < 0.11)
if (process.argv.includes('--report')) {
  for (const n of near.slice(0, 5)) {
    console.log(n[2].toFixed(3).padStart(6), `${n[0]} and ${n[1]} apart`)
  }
}
for (const n of alike) {
  console.error(`accents too alike (${n[2].toFixed(3)} < 0.11): ${n[0]} and ${n[1]}`)
}
if (process.argv.includes('--report')) {
  for (const r of rows) {
    console.log(r[1].toFixed(2).padStart(6), r[0])
  }
}
for (const r of bad) {
  console.error(`contrast ${r[1].toFixed(2)} < ${r[2]}: ${r[0]}`)
}
if (process.argv.includes('--check')) {
  if (readFileSync(join(dir, 'tokens.css'), 'utf8') !== css) {
    console.error('tokens.css is stale: run build.mjs')
    process.exitCode = 1
  }
} else {
  writeFileSync(join(dir, 'tokens.css'), css)
}
if (bad.length || alike.length) {
  process.exitCode = 1
}
