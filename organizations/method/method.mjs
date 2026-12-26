// Epsilon Method v0.1 (RFC 0001): offline validation, dry-run diff and
// read-only routing for a versioned organization file. Dependency-free, no
// network and no writes. The command line lives in cli.mjs.

import { readFileSync } from 'node:fs'
import { parseStrictJson } from './strict-json.mjs'

export const VERSION = '0.1'
export const ID_RE = /^[a-z][a-z0-9-]{0,62}$/
export const ESCALATIONS = ['routine', 'important-only']
export const MAX_BYTES = 1024 * 1024

const ROOT_FIELDS = ['version', 'org', 'roles', 'interfaces']
const ROLE_FIELDS = ['name', 'title', 'reportsTo', 'escalation']
const INTERFACE_FIELDS = ['name', 'routesTo']

// Why: errors must never echo raw document text. A pointer segment is only a
// known field name or an identifier that matched ID_RE; anything else is
// reported as the zero-based member index of its parent object.
const err = (code, pointer, member) =>
  member === undefined ? { code, pointer } : { code, pointer, member }

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function sortErrors(errors) {
  return errors.sort(
    (a, b) =>
      byCodeUnit(a.pointer, b.pointer) ||
      (a.member ?? -1) - (b.member ?? -1) ||
      byCodeUnit(a.code, b.code)
  )
}

function checkString(errors, value, pointer, { blank = false } = {}) {
  if (value === null) {
    errors.push(err('E_NULL', pointer))
  } else if (typeof value !== 'string') {
    errors.push(err('E_TYPE', pointer))
  } else if (!blank && value.trim() === '') {
    errors.push(err('E_BLANK', pointer))
  } else {
    return true
  }
  return false
}

// Validates one keyed section (roles or interfaces) and returns the entries
// that are structurally sound, so reference checks never run on broken ones.
function checkSection(errors, section, pointer, fields, required, checkEntry) {
  const out = new Map()
  if (section === null) {
    errors.push(err('E_NULL', pointer))
    return out
  }
  if (!(section instanceof Map)) {
    errors.push(err('E_TYPE', pointer))
    return out
  }
  let index = -1
  for (const [id, entry] of section) {
    index += 1
    if (!ID_RE.test(id)) {
      errors.push(err('E_ID_FORMAT', pointer, index))
      continue
    }
    const at = `${pointer}/${id}`
    if (entry === null) {
      errors.push(err('E_NULL', at))
      continue
    }
    if (!(entry instanceof Map)) {
      errors.push(err('E_TYPE', at))
      continue
    }
    const before = errors.length
    let member = -1
    for (const key of entry.keys()) {
      member += 1
      if (!fields.includes(key)) {
        errors.push(err('E_UNKNOWN_FIELD', at, member))
      }
    }
    for (const key of required) {
      if (!entry.has(key)) {
        errors.push(err('E_MISSING_FIELD', `${at}/${key}`))
      }
    }
    const value = checkEntry(entry, at)
    if (errors.length === before) {
      out.set(id, value)
    }
  }
  return out
}

function checkGraph(errors, roles, interfaces) {
  for (const id of interfaces.keys()) {
    if (roles.has(id)) {
      errors.push(err('E_ID_COLLISION', `/interfaces/${id}`))
    }
  }
  const refError = (target, pointer) =>
    errors.push(err(interfaces.has(target) ? 'E_REF_NOT_ROLE' : 'E_REF_UNKNOWN', pointer))
  const roots = []
  for (const [id, role] of roles) {
    if (role.reportsTo === undefined) {
      roots.push(id)
    } else if (role.reportsTo === id) {
      errors.push(err('E_SELF_LINK', `/roles/${id}/reportsTo`))
    } else if (!roles.has(role.reportsTo)) {
      refError(role.reportsTo, `/roles/${id}/reportsTo`)
    }
  }
  for (const [id, entry] of interfaces) {
    if (!roles.has(entry.routesTo)) {
      refError(entry.routesTo, `/interfaces/${id}/routesTo`)
    }
  }
  if (roots.length === 0) {
    errors.push(err('E_ROOT_COUNT', '/roles'))
  } else if (roots.length > 1) {
    for (const id of roots) {
      errors.push(err('E_ROOT_COUNT', `/roles/${id}`))
    }
  }
  // Every reporting chain must end at the single root: walk each chain once
  // and flag the roles that sit on a loop.
  const state = new Map()
  for (const start of roles.keys()) {
    const path = []
    let id = start
    while (id !== undefined && roles.has(id) && !state.has(id)) {
      state.set(id, 'walking')
      path.push(id)
      const next = roles.get(id).reportsTo
      id = next === id ? undefined : next
    }
    if (id !== undefined && state.get(id) === 'walking') {
      for (const member of path.slice(path.indexOf(id))) {
        errors.push(err('E_CYCLE', `/roles/${member}/reportsTo`))
      }
    }
    for (const seen of path) {
      state.set(seen, 'done')
    }
  }
}

// Returns { ok, errors, model }. `input` is the file's bytes or its text.
export function validateMethod(input) {
  const parsed = parseStrictJson(input, { maxBytes: MAX_BYTES, safeKey: isSafeSegment })
  if (parsed.error) {
    return { ok: false, errors: [parsed.error] }
  }
  const doc = parsed.value
  if (!(doc instanceof Map)) {
    return { ok: false, errors: [err(doc === null ? 'E_NULL' : 'E_ROOT_TYPE', '')] }
  }
  const errors = []
  let member = -1
  for (const key of doc.keys()) {
    member += 1
    if (!ROOT_FIELDS.includes(key)) {
      errors.push(err('E_UNKNOWN_FIELD', '', member))
    }
  }
  for (const key of ROOT_FIELDS) {
    if (!doc.has(key)) {
      errors.push(err('E_MISSING_FIELD', `/${key}`))
    }
  }
  if (doc.has('version')) {
    // Why: an unknown version means an unknown grammar, so nothing else in
    // the document can be judged against 0.1 rules.
    if (!checkString(errors, doc.get('version'), '/version', { blank: true })) {
      return { ok: false, errors: sortErrors(errors) }
    }
    if (doc.get('version') !== VERSION) {
      return {
        ok: false,
        errors: sortErrors([...errors, err('E_VERSION_UNSUPPORTED', '/version')])
      }
    }
  }
  if (doc.has('org') && checkString(errors, doc.get('org'), '/org', { blank: true })) {
    if (!ID_RE.test(doc.get('org'))) {
      errors.push(err('E_ID_FORMAT', '/org'))
    }
  }
  let roles = new Map()
  if (doc.has('roles')) {
    const section = doc.get('roles')
    if (section instanceof Map && section.size === 0) {
      errors.push(err('E_ROLES_EMPTY', '/roles'))
    }
    roles = checkSection(errors, section, '/roles', ROLE_FIELDS, ['name', 'title'], (entry, at) => {
      const role = { name: entry.get('name'), title: entry.get('title'), escalation: 'routine' }
      for (const key of ['name', 'title']) {
        if (entry.has(key)) {
          checkString(errors, entry.get(key), `${at}/${key}`)
        }
      }
      if (
        entry.has('reportsTo') &&
        checkString(errors, entry.get('reportsTo'), `${at}/reportsTo`, { blank: true })
      ) {
        role.reportsTo = entry.get('reportsTo')
      }
      if (
        entry.has('escalation') &&
        checkString(errors, entry.get('escalation'), `${at}/escalation`, { blank: true })
      ) {
        if (ESCALATIONS.includes(entry.get('escalation'))) {
          role.escalation = entry.get('escalation')
        } else {
          errors.push(err('E_ESCALATION_VALUE', `${at}/escalation`))
        }
      }
      return role
    })
  }
  let interfaces = new Map()
  if (doc.has('interfaces')) {
    interfaces = checkSection(
      errors,
      doc.get('interfaces'),
      '/interfaces',
      INTERFACE_FIELDS,
      INTERFACE_FIELDS,
      (entry, at) => {
        if (entry.has('name')) {
          checkString(errors, entry.get('name'), `${at}/name`)
        }
        if (entry.has('routesTo')) {
          checkString(errors, entry.get('routesTo'), `${at}/routesTo`, { blank: true })
        }
        return { name: entry.get('name'), routesTo: entry.get('routesTo') }
      }
    )
  }
  // Why: graph rules only mean something once every entry is well formed;
  // running them on a half-read document would report phantom roots.
  if (errors.length === 0) {
    checkGraph(errors, roles, interfaces)
  }
  if (errors.length > 0) {
    return { ok: false, errors: sortErrors(errors) }
  }
  return {
    ok: true,
    errors: [],
    model: { version: VERSION, org: doc.get('org'), roles, interfaces }
  }
}

function isSafeSegment(key) {
  return (
    ROOT_FIELDS.includes(key) ||
    ROLE_FIELDS.includes(key) ||
    INTERFACE_FIELDS.includes(key) ||
    ID_RE.test(key)
  )
}

// Managers from `id` up to the root, nearest first.
export function chainOf(model, id) {
  const chain = []
  let next = model.roles.get(id)?.reportsTo
  while (next !== undefined) {
    chain.push(next)
    next = model.roles.get(next).reportsTo
  }
  return chain
}

function diffSection(before, after, fields) {
  const added = [...after.keys()].filter((id) => !before.has(id)).sort(byCodeUnit)
  const removed = [...before.keys()].filter((id) => !after.has(id)).sort(byCodeUnit)
  const modified = []
  for (const id of [...before.keys()].filter((key) => after.has(key)).sort(byCodeUnit)) {
    const changes = fields
      .filter((field) => before.get(id)[field] !== after.get(id)[field])
      .map((field) => ({
        field,
        from: before.get(id)[field] ?? null,
        to: after.get(id)[field] ?? null
      }))
    if (changes.length > 0) {
      modified.push({ id, changes })
    }
  }
  return { added, removed, modified }
}

// Dry-run comparison of two validated models. Identity is the ID: a renamed
// ID is a removal plus an addition, and an edited title is a modification.
export function diffMethod(before, after) {
  const roles = diffSection(before.roles, after.roles, ROLE_FIELDS)
  const interfaces = diffSection(before.interfaces, after.interfaces, INTERFACE_FIELDS)
  const routing = []
  const path = (model, kind, id) =>
    kind === 'role'
      ? chainOf(model, id)
      : [model.interfaces.get(id).routesTo, ...chainOf(model, model.interfaces.get(id).routesTo)]
  for (const [kind, key] of [
    ['role', 'roles'],
    ['interface', 'interfaces']
  ]) {
    for (const id of [...before[key].keys()]
      .filter((entry) => after[key].has(entry))
      .sort(byCodeUnit)) {
      const from = path(before, kind, id)
      const to = path(after, kind, id)
      if (from.join('/') !== to.join('/')) {
        routing.push({ kind, id, from, to })
      }
    }
  }
  const org = before.org === after.org ? null : { from: before.org, to: after.org }
  const sections = [roles, interfaces].flatMap((part) => [part.added, part.removed, part.modified])
  const empty = org === null && routing.length === 0 && sections.every((list) => list.length === 0)
  return { empty, org, roles, interfaces, routing }
}

export function formatDiff(diff) {
  if (diff.empty) {
    return 'no changes\n'
  }
  const lines = []
  if (diff.org) {
    lines.push(`org: ${diff.org.from} -> ${diff.org.to}`)
  }
  for (const key of ['roles', 'interfaces']) {
    const part = diff[key]
    if (part.added.length + part.removed.length + part.modified.length === 0) {
      continue
    }
    lines.push(key)
    for (const id of part.added) {
      lines.push(`  + ${id}`)
    }
    for (const id of part.removed) {
      lines.push(`  - ${id}`)
    }
    for (const { id, changes } of part.modified) {
      lines.push(`  ~ ${id}`)
      for (const change of changes) {
        lines.push(`      ${change.field}: ${change.from ?? '(none)'} -> ${change.to ?? '(none)'}`)
      }
    }
  }
  if (diff.routing.length > 0) {
    lines.push('routing (path to the root, nearest first)')
    for (const { id, from, to } of diff.routing) {
      lines.push(`  ~ ${id}: ${from.join(' > ') || '(root)'}  =>  ${to.join(' > ') || '(root)'}`)
    }
  }
  return `${lines.join('\n')}\n`
}

// Read-only routing. A decision says where a request would go; it never
// authorizes sending or spending, which stay under the existing approval rules.
export function contact(model, recipientId, request = {}) {
  const viaInterface = model.interfaces.has(recipientId)
  const roleId = viaInterface ? model.interfaces.get(recipientId).routesTo : recipientId
  const role = model.roles.get(roleId)
  if (!role) {
    return { deliver: false, code: 'E_REF_UNKNOWN' }
  }
  const justified =
    request.important === true &&
    typeof request.rationale === 'string' &&
    request.rationale.trim() !== ''
  if (role.escalation === 'important-only' && !justified) {
    return { deliver: false, code: 'HELD_FOR_REVIEW', recipient: roleId }
  }
  return { deliver: true, code: 'ROUTED', recipient: roleId }
}

// One manager at a time: the next step up from `fromId`, or a hold.
export function escalate(model, fromId, request = {}) {
  const role = model.roles.get(fromId)
  if (!role) {
    return { deliver: false, code: 'E_REF_UNKNOWN' }
  }
  if (role.reportsTo === undefined) {
    return { deliver: false, code: 'AT_ROOT', recipient: fromId }
  }
  return contact(model, role.reportsTo, request)
}

export function loadMethod(file) {
  return validateMethod(readFileSync(file))
}
