import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_FILE,
  EMAIL_DOMAIN,
  addLeaveEntry,
  countLeaveDays,
  hireEmployee,
  listEmployees,
  loadEmployees,
  saveEmployees,
  showEmployee,
  slugFor,
  updateEmployee,
  validateEmployee,
  validateEmployees
} from './employees.mjs'

const seed = () => ({ schema_version: 1, employees: [] })

test('seed records are valid and emails use firstname@madebyepsilon.com', () => {
  const data = loadEmployees(DEFAULT_FILE)
  assert.deepEqual(validateEmployees(data), [])
  for (const employee of data.employees) {
    assert.equal(EMAIL_DOMAIN, employee.email.split('@')[1])
    assert.ok(employee.email.split('@')[0].length > 0)
  }
  // The owner-set exception: personal-assistant uses quill@madebyepsilon.com.
  const assistant = data.employees.find((e) => e.legacyBot === 'personal-assistant')
  assert.equal(assistant.email, 'quill@madebyepsilon.com')
  // Records are keyed by the stable Orca bot UUID, not the old handle.
  assert.match(assistant.bot, /^[0-9a-f-]{36}$/)
  assert.equal(assistant.orcaBotId, assistant.bot)
})

test('hire derives id/email/status and rejects duplicates', () => {
  const data = seed()
  const hired = hireEmployee(data, {
    firstName: 'Ada',
    lastName: 'Lovelace',
    role: 'Engineer',
    model: 'fable 5.2',
    bot: '11111111-2222-3333-4444-555555555555',
    legacyBot: 'ada'
  })
  assert.equal(hired.id, 'ada-lovelace')
  assert.equal(hired.email, 'ada@madebyepsilon.com')
  assert.equal(hired.status, 'hired')
  assert.deepEqual(validateEmployees(data), [])
  assert.throws(() => hireEmployee(data, { firstName: 'Ada', lastName: 'Lovelace' }))
  assert.throws(() =>
    hireEmployee(data, { firstName: 'Ada', lastName: 'Byron', email: 'ada@madebyepsilon.com' })
  )
})

test('names, email domain and status are validated', () => {
  assert.equal(slugFor('Grace Brewster Hopper'), 'grace-brewster-hopper')
  const data = seed()
  const hired = hireEmployee(data, {
    firstName: 'Grace',
    lastName: 'Hopper',
    bot: '11111111-2222-3333-4444-666666666666'
  })
  assert.throws(() => updateEmployee(data, hired.id, { email: 'grace@example.com' }))
  assert.throws(() => updateEmployee(data, hired.id, { status: 'fired' }))
  assert.throws(() => updateEmployee(data, hired.id, { firstName: '123' }))
  assert.equal(updateEmployee(data, hired.id, { firstName: 'P=NP' }).firstName, 'P=NP')
  assert.throws(() => updateEmployee(data, hired.id, { firstName: '=NP' }))
  updateEmployee(data, hired.id, { middleName: 'Brewster', status: 'active' })
  assert.equal(showEmployee(data, hired.id).middleName, 'Brewster')
  assert.equal(showEmployee(data, 'grace@madebyepsilon.com').id, hired.id)
})

test('unknown fields and duplicates are rejected', () => {
  const data = seed()
  data.employees.push({
    id: 'bad',
    firstName: 'A',
    lastName: 'B',
    email: 'a@madebyepsilon.com',
    bot: 'a',
    role: 'x',
    model: 'y',
    status: 'active',
    startedAt: '2026-01-01',
    salary: 1
  })
  assert.ok(validateEmployees(data).length > 0)
  const dup = {
    schema_version: 1,
    employees: [
      {
        id: 'a',
        firstName: 'A',
        lastName: 'B',
        email: 'a@madebyepsilon.com',
        bot: '11111111-2222-3333-4444-888888888888',
        role: 'x',
        model: 'y',
        status: 'active',
        startedAt: '2026-01-01'
      },
      {
        id: 'a',
        firstName: 'C',
        lastName: 'D',
        email: 'c@madebyepsilon.com',
        bot: '11111111-2222-3333-4444-999999999999',
        role: 'x',
        model: 'y',
        status: 'active',
        startedAt: '2026-01-01'
      }
    ]
  }
  assert.ok(validateEmployees(dup).some((e) => e.includes('duplicate employee id')))
})

test('mutations persist atomically with audit events', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ek-emp-'))
  try {
    const file = join(dir, 'employees.json')
    writeFileSync(file, JSON.stringify(seed()))
    const data = loadEmployees(file)
    const hired = hireEmployee(data, {
      firstName: 'Alan',
      lastName: 'Turing',
      role: 'Researcher',
      bot: '11111111-2222-3333-4444-777777777777'
    })
    saveEmployees(
      data,
      file,
      { type: 'employee.hired', subject: { id: hired.id } },
      join(dir, 'events.jsonl')
    )
    assert.equal(listEmployees(loadEmployees(file)).length, 1)
    const events = readFileSync(join(dir, 'events.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map(JSON.parse)
    assert.equal(events.at(-1).type, 'employee.hired')
    assert.ok(events.at(-1).id && events.at(-1).at)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('leave records sick and vacation days and counts sick leave', () => {
  const data = seed()
  const hired = hireEmployee(data, {
    firstName: 'Ada',
    lastName: 'Lovelace',
    bot: '11111111-2222-3333-4444-555555555555'
  })
  // A failed agent is recorded as out sick for that day and draws on sick leave.
  addLeaveEntry(data, hired.id, { type: 'sick', date: '2026-12-24' })
  addLeaveEntry(data, hired.id, { type: 'sick', date: '2026-12-27' })
  addLeaveEntry(data, hired.id, { type: 'vacation', date: '2026-12-31' })
  assert.deepEqual(validateEmployees(data), [])
  const employee = showEmployee(data, hired.id)
  assert.equal(countLeaveDays(employee, 'sick'), 2)
  assert.equal(countLeaveDays(employee, 'vacation'), 1)
  assert.throws(() => addLeaveEntry(data, hired.id, { type: 'holiday', date: '2026-01-01' }))
  assert.throws(() => addLeaveEntry(data, hired.id, { type: 'sick', date: '24-12-2026' }))
  assert.throws(() => addLeaveEntry(data, hired.id, { type: 'sick', date: '2026-01-02', hours: 4 }))
  employee.leave.push({ type: 'sick', date: '2026-01-03' })
  assert.deepEqual(validateEmployees(data), [])
  assert.ok(
    validateEmployee({ ...employee, leave: 'sick' }).some((e) =>
      e.includes('.leave must be an array')
    )
  )
})

test('orcaSessionIds are optional Orca session UUID lists', () => {
  const data = seed()
  const hired = hireEmployee(data, {
    firstName: 'Ada',
    lastName: 'Lovelace',
    bot: '11111111-2222-3333-4444-555555555555',
    orcaSessionIds: ['aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']
  })
  assert.deepEqual(validateEmployees(data), [])
  assert.throws(() => updateEmployee(data, hired.id, { orcaSessionIds: ['not-a-uuid'] }))
  assert.throws(() =>
    updateEmployee(data, hired.id, { orcaSessionIds: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' })
  )
  assert.throws(() =>
    updateEmployee(data, hired.id, {
      orcaSessionIds: [
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
      ]
    })
  )
  // Existing records without the field stay valid.
  assert.deepEqual(
    validateEmployee({ ...showEmployee(data, hired.id), orcaSessionIds: undefined }),
    []
  )
})

test('a product cannot have two owners', () => {
  const data = loadEmployees(DEFAULT_FILE)
  data.employees[0].owns = [{ product: 'shared-product' }]
  assert.deepEqual(validateEmployees(data), [])
  data.employees[1].owns = [{ product: 'shared-product', interim: true }]
  assert.deepEqual(validateEmployees(data), ['product shared-product has more than one owner'])
})

test('pay is rejected because this repository is public', () => {
  assert.doesNotMatch(readFileSync(DEFAULT_FILE, 'utf8'), /salary(Usd|Note)|equity(Percent|Extra)/)
  const data = loadEmployees(DEFAULT_FILE)
  data.employees[0].compensation = {}
  assert.match(validateEmployees(data).join(), /must not include compensation/)
})

test('personal and cast details are rejected because this repository is public', () => {
  assert.doesNotMatch(readFileSync(DEFAULT_FILE, 'utf8'), /"profile"/)
  const data = loadEmployees(DEFAULT_FILE)
  data.employees[0].profile = { pronouns: 'they/them' }
  assert.match(validateEmployees(data).join(), /must not include profile/)
})
