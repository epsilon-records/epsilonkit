// Bridge between employee records v1 (organizations/employees/employees.json)
// and an Epsilon Method file. v1 names a manager by display text, "Name
// (Title)"; the method file names a role ID. This is the only place display
// text is ever resolved, and it refuses to guess.

import { ID_RE, VERSION } from './method.mjs'

// Field inventory for employee records v1. A field in neither list blocks the
// migration, so new data cannot be dropped without a decision.
export const MAPPED_FIELDS = ['id', 'firstName', 'lastName', 'role', 'reportsTo']
export const RETAINED_FIELDS = [
  'middleName',
  'email',
  'bot',
  'orcaBotId',
  'orcaName',
  'legacyBot',
  'orcaSessionIds',
  'model',
  'status',
  'startedAt',
  'owns',
  'leave',
  'notes'
]

const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const nameOf = (employee) => `${employee.firstName} ${employee.lastName}`
const display = (name, title) => `${name} (${title})`

// Plain object with sorted IDs and a fixed field order, ready to serialize.
export function toDocument(model) {
  const section = (entries, shape) =>
    Object.fromEntries(
      [...entries].sort(([a], [b]) => byCodeUnit(a, b)).map(([id, entry]) => [id, shape(entry)])
    )
  return {
    version: model.version,
    org: model.org,
    roles: section(model.roles, (role) => ({
      name: role.name,
      title: role.title,
      ...(role.reportsTo === undefined ? {} : { reportsTo: role.reportsTo }),
      ...(role.escalation === 'routine' ? {} : { escalation: role.escalation })
    })),
    interfaces: section(model.interfaces, (entry) => ({
      name: entry.name,
      routesTo: entry.routesTo
    }))
  }
}

export const serializeMethod = (model) => `${JSON.stringify(toDocument(model), null, 2)}\n`

// Derives a method model from employee records v1. `config` supplies what v1
// cannot: the org ID and the owner, who is not an employee record. Returns
// { model } or { errors }; any unmapped or unresolved data blocks the result.
export function migrateEmployees(data, config) {
  if (data?.schema_version !== 1 || !Array.isArray(data.employees)) {
    return { errors: [{ code: 'E_MIGRATE_SCHEMA', pointer: '' }] }
  }
  const owner = config?.owner
  const ownerText = [owner?.id, owner?.name, owner?.title, owner?.escalation, config?.org]
  if (
    ownerText.some((value) => typeof value !== 'string') ||
    !Array.isArray(owner.legacyReportsTo)
  ) {
    return { errors: [{ code: 'E_MIGRATE_CONFIG', pointer: '' }] }
  }
  const errors = []
  const known = new Set([...MAPPED_FIELDS, ...RETAINED_FIELDS])
  const idByDisplay = new Map()
  const ids = new Set([owner.id])
  data.employees.forEach((employee, index) => {
    const at = `/employees/${index}`
    if (Object.keys(employee).some((key) => !known.has(key))) {
      errors.push({ code: 'E_MIGRATE_UNMAPPED_FIELD', pointer: at })
    }
    if (typeof employee.id !== 'string' || !ID_RE.test(employee.id) || ids.has(employee.id)) {
      errors.push({ code: 'E_MIGRATE_ID', pointer: at })
      return
    }
    ids.add(employee.id)
    const text = display(nameOf(employee), employee.role)
    // Why: two people with the same name and title make "Name (Title)"
    // ambiguous; null marks the text as unusable instead of picking one.
    idByDisplay.set(text, idByDisplay.has(text) ? null : employee.id)
  })
  const roles = new Map([
    [owner.id, { name: owner.name, title: owner.title, escalation: owner.escalation }]
  ])
  data.employees.forEach((employee, index) => {
    const at = `/employees/${index}/reportsTo`
    let reportsTo
    if (typeof employee.reportsTo !== 'string' || employee.reportsTo === '') {
      errors.push({ code: 'E_MIGRATE_NO_MANAGER', pointer: at })
    } else if (owner.legacyReportsTo.includes(employee.reportsTo)) {
      reportsTo = owner.id
    } else if (idByDisplay.get(employee.reportsTo) === null) {
      errors.push({ code: 'E_MIGRATE_AMBIGUOUS', pointer: at })
    } else if (!idByDisplay.has(employee.reportsTo)) {
      errors.push({ code: 'E_MIGRATE_UNRESOLVED', pointer: at })
    } else {
      reportsTo = idByDisplay.get(employee.reportsTo)
    }
    roles.set(employee.id, {
      name: nameOf(employee),
      title: employee.role,
      reportsTo,
      escalation: 'routine'
    })
  })
  if (errors.length > 0) {
    return { errors }
  }
  return { model: { version: VERSION, org: config.org, roles, interfaces: new Map() } }
}

// Dry run: what employee records v1 would need to change to agree with the
// method model. Only `role` and `reportsTo` are ever derived; every other
// field (bot ID, email, model, status, ownership, leave) is left alone.
export function projectEmployees(model, data, config) {
  const errors = []
  const changes = []
  const seen = new Set([config.owner.id])
  data.employees.forEach((employee, index) => {
    const role = model.roles.get(employee.id)
    if (!role) {
      errors.push({ code: 'E_SYNC_MISSING_ROLE', pointer: `/employees/${index}` })
      return
    }
    seen.add(employee.id)
    if (role.name !== nameOf(employee)) {
      errors.push({ code: 'E_SYNC_NAME', pointer: `/employees/${index}` })
    }
    const manager = model.roles.get(role.reportsTo)
    const expected = {
      role: role.title,
      reportsTo: manager ? display(manager.name, manager.title) : undefined
    }
    for (const field of ['role', 'reportsTo']) {
      if (employee[field] !== expected[field]) {
        changes.push({
          id: employee.id,
          field,
          from: employee[field] ?? null,
          to: expected[field] ?? null
        })
      }
    }
  })
  for (const id of [...model.roles.keys()].sort(byCodeUnit)) {
    if (!seen.has(id)) {
      errors.push({ code: 'E_SYNC_MISSING_EMPLOYEE', pointer: `/roles/${id}` })
    }
  }
  return { errors, changes }
}
