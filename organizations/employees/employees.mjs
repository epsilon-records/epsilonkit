#!/usr/bin/env node
// Employee records and hiring flow for EpsilonKit agents.
// Canonical data lives in organizations/employees/employees.json; every mutation
// validates the whole registry and appends an auditable event to employees-events.jsonl.
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export const EMAIL_DOMAIN = 'madebyepsilon.com'
// "=" is allowed for P=NP Oracle.
export const NAME_RE = /^[A-Za-z][A-Za-z'=-]{0,63}$/
export const ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/
export const STATUSES = ['candidate', 'hired', 'active', 'paused', 'departed']
export const LEAVE_TYPES = ['sick', 'vacation']
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const DIR = import.meta.dirname
export const DEFAULT_FILE = join(DIR, 'employees.json')
export const EVENTS_FILE = join(DIR, 'employees-events.jsonl')

export function employeesPath(value = process.env.EPSILONKIT_EMPLOYEES_FILE) {
  return resolve(value || DEFAULT_FILE)
}

export function slugFor(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function emailFor(firstName) {
  const local = String(firstName)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
  if (!local) {
    throw new Error('firstName must contain letters')
  }
  return `${local}@${EMAIL_DOMAIN}`
}

export function validateEmployee(employee) {
  const errors = []
  if (!employee || typeof employee !== 'object') {
    return ['employee must be an object']
  }
  const allowed = [
    'id',
    'firstName',
    'middleName',
    'lastName',
    'email',
    'bot',
    'orcaBotId',
    'orcaName',
    'legacyBot',
    'orcaSessionIds',
    'role',
    'model',
    'status',
    'startedAt',
    'reportsTo',
    'notes',
    'owns',
    'leave'
  ]
  for (const key of Object.keys(employee)) {
    if (!allowed.includes(key)) {
      errors.push(`employee ${employee.id} has unknown field ${key}`)
    }
  }
  if (!ID_RE.test(employee.id || '')) {
    errors.push(`invalid employee id: ${employee.id}`)
  }
  for (const field of ['firstName', 'lastName']) {
    if (!NAME_RE.test(employee[field] || '')) {
      errors.push(`employee ${employee.id}.${field} must be a name`)
    }
  }
  if (
    employee.middleName !== undefined &&
    employee.middleName !== null &&
    !NAME_RE.test(employee.middleName)
  ) {
    errors.push(`employee ${employee.id}.middleName must be a name`)
  }
  if (
    typeof employee.email !== 'string' ||
    !/^[a-z0-9._%+-]+@madebyepsilon\.com$/.test(employee.email)
  ) {
    errors.push(`employee ${employee.id}.email must be firstname@${EMAIL_DOMAIN}`)
  }
  if (typeof employee.bot !== 'string' || !employee.bot.trim()) {
    errors.push(`employee ${employee.id}.bot is required`)
  }
  // This repository is public: pay and personal/cast details live only in the private organization repository.
  if (employee.compensation !== undefined) {
    errors.push(`employee ${employee.id} must not include compensation in this public repository`)
  }
  if (employee.profile !== undefined) {
    errors.push(`employee ${employee.id} must not include profile in this public repository`)
  }
  // bot is the stable Orca bot id (UUID); the old handle is kept in legacyBot.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employee.bot)) {
    errors.push(`employee ${employee.id}.bot must be the Orca bot UUID`)
  }
  if (employee.orcaBotId !== undefined && employee.orcaBotId !== employee.bot) {
    errors.push(`employee ${employee.id}.orcaBotId must match bot`)
  }
  if (employee.owns !== undefined) {
    if (!Array.isArray(employee.owns)) {
      errors.push(`employee ${employee.id}.owns must be an array`)
    } else {
      employee.owns.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push(`employee ${employee.id}.owns[${index}] must be an object`)
          return
        }
        for (const key of Object.keys(entry)) {
          if (!['product', 'interim'].includes(key)) {
            errors.push(`employee ${employee.id}.owns[${index}] has unknown field ${key}`)
          }
        }
        if (typeof entry.product !== 'string' || !ID_RE.test(entry.product)) {
          errors.push(`employee ${employee.id}.owns[${index}].product must be a product id`)
        }
        if (entry.interim !== undefined && typeof entry.interim !== 'boolean') {
          errors.push(`employee ${employee.id}.owns[${index}].interim must be a boolean`)
        }
      })
    }
  }
  if (employee.leave !== undefined) {
    if (!Array.isArray(employee.leave)) {
      errors.push(`employee ${employee.id}.leave must be an array`)
    } else {
      employee.leave.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push(`employee ${employee.id}.leave[${index}] must be an object`)
          return
        }
        for (const key of Object.keys(entry)) {
          if (!['type', 'date'].includes(key)) {
            errors.push(`employee ${employee.id}.leave[${index}] has unknown field ${key}`)
          }
        }
        if (!LEAVE_TYPES.includes(entry.type)) {
          errors.push(
            `employee ${employee.id}.leave[${index}].type must be one of ${LEAVE_TYPES.join(', ')}`
          )
        }
        if (typeof entry.date !== 'string' || !DATE_RE.test(entry.date)) {
          errors.push(`employee ${employee.id}.leave[${index}].date must be YYYY-MM-DD`)
        }
      })
    }
  }
  // Orca session ids (chat sessions) whose workers the failed-state sweep attributes to this employee.
  if (employee.orcaSessionIds !== undefined) {
    if (!Array.isArray(employee.orcaSessionIds)) {
      errors.push(`employee ${employee.id}.orcaSessionIds must be an array`)
    } else {
      const seen = new Set()
      employee.orcaSessionIds.forEach((value, index) => {
        if (
          typeof value !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
        ) {
          errors.push(
            `employee ${employee.id}.orcaSessionIds[${index}] must be an Orca session UUID`
          )
        } else if (seen.has(value.toLowerCase())) {
          errors.push(`employee ${employee.id}.orcaSessionIds[${index}] is a duplicate`)
        }
        seen.add(typeof value === 'string' ? value.toLowerCase() : value)
      })
    }
  }
  if (typeof employee.role !== 'string' || !employee.role.trim()) {
    errors.push(`employee ${employee.id}.role is required`)
  }
  if (typeof employee.model !== 'string' || !employee.model.trim()) {
    errors.push(`employee ${employee.id}.model is required`)
  }
  if (!STATUSES.includes(employee.status)) {
    errors.push(`employee ${employee.id}.status must be one of ${STATUSES.join(', ')}`)
  }
  if (typeof employee.startedAt !== 'string' || !DATE_RE.test(employee.startedAt)) {
    errors.push(`employee ${employee.id}.startedAt must be YYYY-MM-DD`)
  }
  return errors
}

export function validateEmployees(data) {
  const errors = []
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return ['registry must be an object']
  }
  if (data.schema_version !== 1) {
    errors.push('schema_version must be 1')
  }
  if (!Array.isArray(data.employees)) {
    return [...errors, 'employees must be an array']
  }
  const ids = new Set()
  const emails = new Set()
  const ownedProducts = new Set()
  for (const employee of data.employees) {
    errors.push(...validateEmployee(employee))
    if (ids.has(employee.id)) {
      errors.push(`duplicate employee id: ${employee.id}`)
    }
    ids.add(employee.id)
    if (emails.has(employee.email)) {
      errors.push(`duplicate employee email: ${employee.email}`)
    }
    emails.add(employee.email)
    for (const entry of Array.isArray(employee.owns) ? employee.owns : []) {
      if (ownedProducts.has(entry?.product)) {
        errors.push(`product ${entry?.product} has more than one owner`)
      }
      ownedProducts.add(entry?.product)
    }
  }
  return errors
}

export function loadEmployees(file = employeesPath()) {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  const errors = validateEmployees(data)
  if (errors.length) {
    throw new Error(`invalid employees:\n- ${errors.join('\n- ')}`)
  }
  return data
}

export function saveEmployees(
  data,
  file = employeesPath(),
  event = null,
  eventFile = join(dirname(file), 'employees-events.jsonl')
) {
  const errors = validateEmployees(data)
  if (errors.length) {
    throw new Error(`invalid employees:\n- ${errors.join('\n- ')}`)
  }
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o644 })
  renameSync(tmp, file)
  if (event) {
    mkdirSync(dirname(eventFile), { recursive: true })
    appendFileSync(
      eventFile,
      `${JSON.stringify({ ...event, id: randomUUID(), at: new Date().toISOString() })}\n`
    )
  }
}

export function listEmployees(data) {
  return data.employees
}

export function showEmployee(data, id) {
  const employee = data.employees.find((e) => e.id === id || e.email === id)
  if (!employee) {
    throw new Error(`employee not found: ${id}`)
  }
  return employee
}

/** Hiring flow: derive id/email/status and defaults, then add the record. */
export function hireEmployee(data, input, defaults = {}) {
  const firstName = String(input.firstName || '').trim()
  const lastName = String(input.lastName || '').trim()
  const id = input.id ? String(input.id) : slugFor(`${firstName}-${lastName}`)
  if (data.employees.some((e) => e.id === id)) {
    throw new Error(`employee already exists: ${id}`)
  }
  if (!input.bot) {
    throw new Error('hire needs the Orca bot UUID (--bot) assigned when the bot is created')
  }
  const email = input.email || emailFor(firstName)
  if (data.employees.some((e) => e.email === email)) {
    throw new Error(`email already in use: ${email}`)
  }
  const employee = {
    id,
    firstName,
    ...(input.middleName ? { middleName: String(input.middleName).trim() } : {}),
    lastName,
    email,
    bot: input.bot,
    ...(input.orcaName ? { orcaName: input.orcaName } : {}),
    ...(input.legacyBot ? { legacyBot: input.legacyBot } : {}),
    ...(input.orcaSessionIds ? { orcaSessionIds: input.orcaSessionIds } : {}),
    role: input.role || defaults.role || 'Engineer',
    model: input.model || defaults.model || 'deepseek 4.1 flash',
    status: input.status || 'hired',
    startedAt: input.startedAt || new Date().toISOString().slice(0, 10),
    ...(input.reportsTo ? { reportsTo: String(input.reportsTo) } : {}),
    ...(input.notes ? { notes: String(input.notes) } : {})
  }
  const errors = validateEmployee(employee)
  if (errors.length) {
    throw new Error(errors.join('; '))
  }
  data.employees.push(employee)
  return employee
}

export function updateEmployee(data, id, changes) {
  const employee = showEmployee(data, id)
  // Validate a candidate copy first so a rejected change never leaves a half-mutated record.
  const candidate = { ...employee }
  for (const field of [
    'firstName',
    'middleName',
    'lastName',
    'bot',
    'role',
    'model',
    'status',
    'startedAt',
    'reportsTo',
    'notes',
    'orcaSessionIds'
  ]) {
    if (changes[field] === undefined) {
      continue
    }
    if (field === 'middleName' && (changes[field] === null || changes[field] === '')) {
      delete candidate.middleName
      continue
    }
    candidate[field] = changes[field]
  }
  if (changes.email !== undefined && changes.email !== candidate.email) {
    if (!/^[a-z0-9._%+-]+@madebyepsilon\.com$/.test(changes.email)) {
      throw new Error(`email must be firstname@${EMAIL_DOMAIN}`)
    }
    if (data.employees.some((e) => e.email === changes.email && e.id !== candidate.id)) {
      throw new Error(`email already in use: ${changes.email}`)
    }
    candidate.email = changes.email
  }
  const errors = validateEmployee(candidate)
  if (errors.length) {
    throw new Error(errors.join('; '))
  }
  Object.assign(employee, candidate)
  return employee
}

export function countLeaveDays(employee, type) {
  return (employee.leave || []).filter((entry) => entry.type === type).length
}

/** Record a leave day ("out sick on <date>") and return the appended entry. */
export function addLeaveEntry(data, id, entry) {
  const employee = showEmployee(data, id)
  const candidate = { ...entry }
  const errors = validateEmployee({
    ...employee,
    leave: [...(employee.leave || []), candidate]
  }).filter((error) => error.includes('.leave'))
  if (errors.length) {
    throw new Error(errors.join('; '))
  }
  employee.leave = [...(employee.leave || []), candidate]
  return candidate
}

export function mutate(file, fn, eventType) {
  const data = loadEmployees(file)
  const result = fn(data)
  saveEmployees(data, file, { type: eventType, subject: result })
  return result
}

function parseFlags(args) {
  const out = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('--')) {
      continue
    }
    const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    const next = args[i + 1]
    if (next === undefined || next.startsWith('--')) {
      out[key] = true
    } else {
      out[key] = next
      i++
    }
  }
  return out
}

function positional(rest) {
  const out = []
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) {
      if (rest[i + 1] !== undefined && !rest[i + 1].startsWith('--')) {
        i++
      }
      continue
    }
    out.push(rest[i])
  }
  return out
}

function main(argv) {
  const [command, ...rest] = argv
  const file = employeesPath()
  const flags = parseFlags(rest)
  if (flags.orcaSessionIds !== undefined && flags.orcaSessionIds !== true) {
    flags.orcaSessionIds = String(flags.orcaSessionIds)
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
  }
  const pos = positional(rest)
  let result
  switch (command) {
    case 'validate': {
      const data = JSON.parse(readFileSync(file, 'utf8'))
      const errors = validateEmployees(data)
      if (errors.length) {
        console.error(errors.join('\n'))
        process.exit(1)
      }
      result = { ok: true, employees: data.employees.length }
      break
    }
    case 'list':
      result = listEmployees(loadEmployees(file))
      break
    case 'show':
      result = showEmployee(loadEmployees(file), pos[0] || flags.id)
      break
    case 'hire':
      result = mutate(
        file,
        (d) =>
          hireEmployee(d, {
            firstName: pos[0] || flags.firstName,
            middleName: flags.middleName,
            lastName: pos[1] || flags.lastName,
            email: flags.email,
            bot: flags.bot,
            role: flags.role,
            model: flags.model,
            status: flags.status,
            reportsTo: flags.reportsTo,
            notes: flags.notes,
            orcaSessionIds: flags.orcaSessionIds
          }),
        'employee.hired'
      )
      break
    case 'update':
      result = mutate(file, (d) => updateEmployee(d, pos[0] || flags.id, flags), 'employee.updated')
      break
    case 'leave':
      result = mutate(
        file,
        (d) => addLeaveEntry(d, pos[0] || flags.id, { type: flags.type, date: flags.date }),
        'employee.leave'
      )
      break
    default:
      console.error('Usage: employees.mjs <validate|list|show|hire|update|leave> ...')
      process.exit(1)
  }
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2))
}
