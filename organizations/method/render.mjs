// Renders a validated Epsilon Method model: the reporting tree, and the
// interface links kept apart from it because an interface holds no authority.
// Nothing here publishes; a public render needs a reviewed allowlist.

import { ID_RE, VERSION } from './method.mjs'
import { parseStrictJson } from './strict-json.mjs'

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function childrenOf(model) {
  const children = new Map([...model.roles.keys()].map((id) => [id, []]))
  let root
  for (const [id, role] of model.roles) {
    if (role.reportsTo === undefined) {
      root = id
    } else {
      children.get(role.reportsTo).push(id)
    }
  }
  for (const list of children.values()) {
    list.sort(byCodeUnit)
  }
  return { root, children }
}

export function renderText(model, { isPublic = false } = {}) {
  const { root, children } = childrenOf(model)
  const label = (id) => {
    const role = model.roles.get(id)
    const flag = role.escalation === 'important-only' ? ' (important-only)' : ''
    return `${role.name} — ${role.title} [${id}]${flag}`
  }
  const lines = [
    `${model.org} · Epsilon Method ${model.version} · ${isPublic ? 'public render from a reviewed allowlist' : 'internal render, not for publication'}`,
    '',
    label(root)
  ]
  const walk = (id, prefix) => {
    const list = children.get(id)
    list.forEach((child, index) => {
      const last = index === list.length - 1
      lines.push(`${prefix}${last ? '└─ ' : '├─ '}${label(child)}`)
      walk(child, `${prefix}${last ? '   ' : '│  '}`)
    })
  }
  walk(root, '')
  const interfaces = [...model.interfaces.keys()].sort(byCodeUnit)
  if (interfaces.length > 0) {
    lines.push('', 'Interfaces (route work, hold no authority)')
    for (const id of interfaces) {
      const entry = model.interfaces.get(id)
      lines.push(
        `  ${entry.name} [${id}] → ${model.roles.get(entry.routesTo).name} [${entry.routesTo}]`
      )
    }
  }
  return `${lines.join('\n')}\n`
}

// Why: names and titles are free text, and Mermaid reads quotes and angle
// brackets inside a label as syntax.
const mermaidText = (value) =>
  value.replace(/[#"<>&]/g, (char) => `#${char.codePointAt(0)};`).replace(/\s+/g, ' ')
// Why: IDs never contain "_", so swapping "-" for it cannot merge two IDs.
const node = (kind, id) => `${kind}_${id.replaceAll('-', '_')}`

export function renderMermaid(model, { isPublic = false } = {}) {
  const { root, children } = childrenOf(model)
  const lines = [
    `%% ${model.org} · Epsilon Method ${model.version} · ${isPublic ? 'public render from a reviewed allowlist' : 'internal render, not for publication'}`,
    'flowchart TD'
  ]
  const walk = (id) => {
    const role = model.roles.get(id)
    lines.push(`  ${node('r', id)}["${mermaidText(role.name)}<br/>${mermaidText(role.title)}"]`)
    for (const child of children.get(id)) {
      walk(child)
      lines.push(`  ${node('r', id)} --> ${node('r', child)}`)
    }
  }
  walk(root)
  for (const id of [...model.interfaces.keys()].sort(byCodeUnit)) {
    const entry = model.interfaces.get(id)
    lines.push(
      `  ${node('i', id)}(["${mermaidText(entry.name)}"]) -.-> ${node('r', entry.routesTo)}`
    )
  }
  return `${lines.join('\n')}\n`
}

// Narrows a model to the IDs a reviewed allowlist names. The allowlist is
// { "version": "0.1", "org": ID, "roles": [ID...], "interfaces": [ID...] }.
// A listed role whose manager is not listed is an error rather than a silent
// re-parenting, so a public chart never shows a reporting line that is not real.
export function applyAllowlist(model, input) {
  const parsed = parseStrictJson(input, { maxBytes: 1024 * 1024 })
  const bad = (code, pointer = '', member) => ({
    errors: [member === undefined ? { code, pointer } : { code, pointer, member }]
  })
  const list = parsed.value
  if (parsed.error || !(list instanceof Map)) {
    return bad('E_ALLOWLIST_FORMAT')
  }
  const keys = ['version', 'org', 'roles', 'interfaces']
  if (
    list.size !== keys.length ||
    keys.some((key) => !list.has(key)) ||
    list.get('version') !== VERSION
  ) {
    return bad('E_ALLOWLIST_FORMAT')
  }
  if (list.get('org') !== model.org) {
    return bad('E_ALLOWLIST_ORG', '/org')
  }
  const errors = []
  const pick = (key) => {
    const ids = list.get(key)
    const out = new Map()
    if (!Array.isArray(ids)) {
      errors.push({ code: 'E_ALLOWLIST_FORMAT', pointer: `/${key}` })
      return out
    }
    ids.forEach((id, member) => {
      if (typeof id !== 'string' || !ID_RE.test(id) || !model[key].has(id) || out.has(id)) {
        errors.push({ code: 'E_ALLOWLIST_UNKNOWN', pointer: `/${key}`, member })
      } else {
        out.set(id, model[key].get(id))
      }
    })
    return out
  }
  const roles = pick('roles')
  const interfaces = pick('interfaces')
  if (errors.length === 0 && roles.size === 0) {
    errors.push({ code: 'E_ALLOWLIST_FORMAT', pointer: '/roles' })
  }
  for (const [id, role] of roles) {
    if (role.reportsTo !== undefined && !roles.has(role.reportsTo)) {
      errors.push({ code: 'E_ALLOWLIST_GAP', pointer: `/roles/${id}` })
    }
  }
  for (const [id, entry] of interfaces) {
    if (!roles.has(entry.routesTo)) {
      errors.push({ code: 'E_ALLOWLIST_GAP', pointer: `/interfaces/${id}` })
    }
  }
  return errors.length > 0 ? { errors } : { model: { ...model, roles, interfaces } }
}
