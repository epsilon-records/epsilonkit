import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chainOf, contact, diffMethod, escalate, formatDiff, validateMethod } from './method.mjs'
import { applyAllowlist, renderMermaid, renderText } from './render.mjs'
import { migrateEmployees, projectEmployees, serializeMethod } from './employees-bridge.mjs'
import { main } from './cli.mjs'

const DIR = import.meta.dirname
const CANONICAL = join(DIR, '..', 'epsilon.method')
const BASELINE = join(DIR, 'fixtures', 'epsilon.baseline.method')
const EMPLOYEES = join(DIR, '..', 'employees', 'employees.json')
const MIGRATION = JSON.parse(readFileSync(join(DIR, 'migration.json'), 'utf8'))

// The illustrative reduced organization from RFC 0001, verbatim.
const EXAMPLE = `{
  "version": "0.1",
  "org": "epsilon",
  "roles": {
    "owner": {"name": "Nate Houk", "title": "Owner", "escalation": "important-only"},
    "octavia": {"name": "Octavia Sterling", "title": "President of Epsilon", "reportsTo": "owner"},
    "pepper": {"name": "Pepper Quill", "title": "Chief of Staff", "reportsTo": "octavia"}
  },
  "interfaces": {
    "ceo": {"name": "CEO by Epsilon", "routesTo": "octavia"}
  }
}`

const example = () => JSON.parse(EXAMPLE)
const text = (document) => JSON.stringify(document)
const edit = (change) => {
  const document = example()
  change(document)
  return text(document)
}
const codes = (input) =>
  validateMethod(input).errors.map((error) => `${error.code} ${error.pointer}`)
const model = (input) => {
  const result = validateMethod(input)
  assert.deepEqual(result.errors, [])
  return result.model
}

test('the RFC example is valid and escalation defaults to routine', () => {
  const result = model(EXAMPLE)
  assert.deepEqual([...result.roles.keys()], ['owner', 'octavia', 'pepper'])
  assert.equal(result.roles.get('pepper').escalation, 'routine')
  assert.equal(result.roles.get('owner').escalation, 'important-only')
  assert.deepEqual(chainOf(result, 'pepper'), ['octavia', 'owner'])
})

test('reordered keys, whitespace and an explicit default produce an empty diff', () => {
  const reordered = `{"interfaces":{"ceo":{"routesTo":"octavia","name":"CEO by Epsilon"}},
    "roles":{"pepper":{"reportsTo":"octavia","title":"Chief of Staff","name":"Pepper Quill","escalation":"routine"},
      "octavia":{"reportsTo":"owner","name":"Octavia Sterling","title":"President of Epsilon"},
      "owner":{"escalation":"important-only","title":"Owner","name":"Nate Houk"}},
    "org":"epsilon",   "version":"0.1"}`
  const diff = diffMethod(model(EXAMPLE), model(reordered))
  assert.equal(diff.empty, true)
  assert.equal(formatDiff(diff), 'no changes\n')
})

test('a title-only change is a modification that keeps identity and routing', () => {
  const after = edit((document) => {
    document.roles.octavia.title = 'Chief Executive'
  })
  const diff = diffMethod(model(EXAMPLE), model(after))
  assert.deepEqual(diff.roles, {
    added: [],
    removed: [],
    modified: [
      {
        id: 'octavia',
        changes: [{ field: 'title', from: 'President of Epsilon', to: 'Chief Executive' }]
      }
    ]
  })
  assert.deepEqual(diff.routing, [])
  assert.deepEqual(chainOf(model(after), 'pepper'), ['octavia', 'owner'])
})

test('a changed ID is a removal plus an addition, listed in lexical order', () => {
  const after = edit((document) => {
    document.roles.zed = { ...document.roles.pepper }
    document.roles.amy = { name: 'Amy Roe', title: 'Analyst', reportsTo: 'octavia' }
    delete document.roles.pepper
  })
  const diff = diffMethod(model(EXAMPLE), model(after))
  assert.deepEqual(diff.roles.added, ['amy', 'zed'])
  assert.deepEqual(diff.roles.removed, ['pepper'])
  assert.deepEqual(diff.roles.modified, [])
})

test('duplicate keys are rejected at every level, even when escaped', () => {
  assert.deepEqual(codes('{"version":"0.1","version":"0.1"}'), ['E_JSON_DUPLICATE_KEY '])
  assert.deepEqual(
    codes(EXAMPLE.replace('"title": "Owner"', '"title": "Owner", "title": "Founder"')),
    ['E_JSON_DUPLICATE_KEY /roles/owner']
  )
  assert.deepEqual(codes(EXAMPLE.replace('"pepper":', '"\\u006fwner":')), [
    'E_JSON_DUPLICATE_KEY /roles'
  ])
})

test('broken references are rejected', () => {
  assert.deepEqual(codes(edit((document) => (document.roles.pepper.reportsTo = 'nobody'))), [
    'E_REF_UNKNOWN /roles/pepper/reportsTo'
  ])
  assert.deepEqual(codes(edit((document) => (document.interfaces.ceo.routesTo = 'nobody'))), [
    'E_REF_UNKNOWN /interfaces/ceo/routesTo'
  ])
})

test('cycles and self-links are rejected', () => {
  const cycle = edit((document) => {
    document.roles.octavia.reportsTo = 'pepper'
  })
  assert.deepEqual(codes(cycle), [
    'E_CYCLE /roles/octavia/reportsTo',
    'E_CYCLE /roles/pepper/reportsTo'
  ])
  const feeder = edit((document) => {
    document.roles.octavia.reportsTo = 'pepper'
    document.roles.amy = { name: 'Amy Roe', title: 'Analyst', reportsTo: 'pepper' }
  })
  assert.deepEqual(codes(feeder), [
    'E_CYCLE /roles/octavia/reportsTo',
    'E_CYCLE /roles/pepper/reportsTo'
  ])
  assert.deepEqual(codes(edit((document) => (document.roles.pepper.reportsTo = 'pepper'))), [
    'E_SELF_LINK /roles/pepper/reportsTo'
  ])
  const noRoot = edit((document) => {
    document.roles.owner.reportsTo = 'pepper'
  })
  assert.ok(codes(noRoot).includes('E_ROOT_COUNT /roles'))
  assert.ok(codes(noRoot).includes('E_CYCLE /roles/owner/reportsTo'))
})

test('a second root is rejected', () => {
  assert.deepEqual(codes(edit((document) => delete document.roles.pepper.reportsTo)), [
    'E_ROOT_COUNT /roles/owner',
    'E_ROOT_COUNT /roles/pepper'
  ])
})

test('an unknown version is rejected before anything else is judged', () => {
  for (const version of ['0.2', '1.0', '0.1.0', '']) {
    assert.deepEqual(codes(edit((document) => Object.assign(document, { version, extra: 1 }))), [
      'E_UNKNOWN_FIELD ',
      'E_VERSION_UNSUPPORTED /version'
    ])
  }
  assert.deepEqual(codes(edit((document) => (document.version = 0.1))), ['E_TYPE /version'])
})

test('an interface cannot be a manager, a route target or share a role ID', () => {
  assert.deepEqual(codes(edit((document) => (document.roles.pepper.reportsTo = 'ceo'))), [
    'E_REF_NOT_ROLE /roles/pepper/reportsTo'
  ])
  const chained = edit((document) => {
    document.interfaces.desk = { name: 'Desk', routesTo: 'ceo' }
  })
  assert.deepEqual(codes(chained), ['E_REF_NOT_ROLE /interfaces/desk/routesTo'])
  const collision = edit((document) => {
    document.interfaces.pepper = { name: 'Pepper line', routesTo: 'octavia' }
  })
  assert.deepEqual(codes(collision), ['E_ID_COLLISION /interfaces/pepper'])
})

test('routine escalation is blocked at the owner and goes one manager at a time', () => {
  const org = model(EXAMPLE)
  assert.deepEqual(escalate(org, 'pepper'), { deliver: true, code: 'ROUTED', recipient: 'octavia' })
  assert.deepEqual(escalate(org, 'octavia'), {
    deliver: false,
    code: 'HELD_FOR_REVIEW',
    recipient: 'owner'
  })
  for (const request of [
    { important: true },
    { important: true, rationale: '  ' },
    { rationale: 'because' }
  ]) {
    assert.equal(escalate(org, 'octavia', request).deliver, false)
  }
  assert.deepEqual(
    escalate(org, 'octavia', { important: true, rationale: 'Contract deadline today' }),
    { deliver: true, code: 'ROUTED', recipient: 'owner' }
  )
  assert.deepEqual(escalate(org, 'owner'), { deliver: false, code: 'AT_ROOT', recipient: 'owner' })
  assert.deepEqual(contact(org, 'ceo'), { deliver: true, code: 'ROUTED', recipient: 'octavia' })
  assert.deepEqual(contact(org, 'nobody'), { deliver: false, code: 'E_REF_UNKNOWN' })
})

test('unknown fields, nulls, blanks and wrong types are rejected', () => {
  const cases = [
    [(document) => (document.secrets = {}), ['E_UNKNOWN_FIELD ']],
    [(document) => (document.roles.pepper.access = 'admin'), ['E_UNKNOWN_FIELD /roles/pepper']],
    [
      (document) => (document.interfaces.ceo.authority = 'all'),
      ['E_UNKNOWN_FIELD /interfaces/ceo']
    ],
    [(document) => (document.roles.pepper.reportsTo = null), ['E_NULL /roles/pepper/reportsTo']],
    [(document) => (document.interfaces = null), ['E_NULL /interfaces']],
    [(document) => (document.roles.pepper = null), ['E_NULL /roles/pepper']],
    [(document) => (document.roles.pepper.name = '  '), ['E_BLANK /roles/pepper/name']],
    [(document) => (document.roles.pepper.title = 7), ['E_TYPE /roles/pepper/title']],
    [(document) => delete document.roles.pepper.title, ['E_MISSING_FIELD /roles/pepper/title']],
    [
      (document) => delete document.interfaces.ceo.routesTo,
      ['E_MISSING_FIELD /interfaces/ceo/routesTo']
    ],
    [(document) => delete document.interfaces, ['E_MISSING_FIELD /interfaces']],
    [(document) => (document.roles = {}), ['E_ROLES_EMPTY /roles']],
    [(document) => (document.roles = []), ['E_TYPE /roles']],
    [
      (document) => (document.roles.pepper.escalation = 'never'),
      ['E_ESCALATION_VALUE /roles/pepper/escalation']
    ],
    [(document) => (document.org = 'Epsilon Inc'), ['E_ID_FORMAT /org']],
    [(document) => (document.roles['Pepper Quill'] = document.roles.pepper), ['E_ID_FORMAT /roles']]
  ]
  for (const [change, expected] of cases) {
    assert.deepEqual(codes(edit(change)), expected)
  }
  assert.deepEqual(codes('[]'), ['E_ROOT_TYPE '])
  assert.deepEqual(codes('null'), ['E_NULL '])
  assert.deepEqual(codes('{"version":"0.1",}'), ['E_JSON_SYNTAX '])
  assert.deepEqual(codes(`${EXAMPLE}{}`), ['E_JSON_SYNTAX '])
  assert.deepEqual(codes(`\uFEFF${EXAMPLE}`), ['E_JSON_SYNTAX '])
  assert.deepEqual(codes(Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d])), ['E_ENCODING '])
  assert.deepEqual(codes(' '.repeat(1024 * 1024 + 1)), ['E_TOO_LARGE '])
  assert.deepEqual(codes('['.repeat(64)), ['E_JSON_DEPTH '])
})

test('errors never echo raw document text', () => {
  const marker = 'hunter2-TOKEN'
  const inputs = [
    edit((document) => (document.roles.pepper[marker] = marker)),
    edit((document) => (document.roles[marker] = { name: marker, title: marker })),
    edit((document) => (document.roles.pepper.reportsTo = marker)),
    edit((document) => (document.roles.pepper.escalation = marker)),
    edit((document) => (document[marker] = marker)),
    `{"${marker}":1,"${marker}":2}`,
    `{"version":"0.1","org":${marker}}`
  ]
  for (const input of inputs) {
    const result = validateMethod(input)
    assert.equal(result.ok, false)
    assert.equal(JSON.stringify(result).includes(marker), false)
  }
  assert.deepEqual(validateMethod(inputs[0]).errors, [
    { code: 'E_UNKNOWN_FIELD', pointer: '/roles/pepper', member: 3 }
  ])
})

test('a key named __proto__ is data, not a prototype', () => {
  const input = EXAMPLE.replace(
    '"interfaces": {',
    '"interfaces": {"__proto__": {"name": "x", "routesTo": "owner"},'
  )
  assert.deepEqual(validateMethod(input).errors, [
    { code: 'E_ID_FORMAT', pointer: '/interfaces', member: 0 }
  ])
})

test('the canonical organization is valid and differs from the baseline only as approved', () => {
  const before = model(readFileSync(BASELINE))
  const after = model(readFileSync(CANONICAL))
  const diff = diffMethod(before, after)
  assert.equal(diff.org, null)
  assert.deepEqual(diff.roles, {
    added: [],
    removed: [],
    modified: [
      {
        id: 'ceo',
        changes: [
          { field: 'title', from: 'CEO', to: 'President of Epsilon' },
          { field: 'reportsTo', from: 'personal-assistant', to: 'owner' }
        ]
      },
      { id: 'personal-assistant', changes: [{ field: 'reportsTo', from: 'owner', to: 'ceo' }] }
    ]
  })
  assert.deepEqual(diff.interfaces, { added: ['ceo-by-epsilon'], removed: [], modified: [] })
  assert.deepEqual(after.interfaces.get('ceo-by-epsilon'), {
    name: 'CEO by Epsilon',
    routesTo: 'ceo'
  })
  assert.deepEqual(chainOf(after, 'personal-assistant'), ['ceo', 'owner'])
  assert.equal(after.roles.get('owner').escalation, 'important-only')
  assert.equal(readFileSync(CANONICAL, 'utf8'), serializeMethod(after))
})

test('employee records agree with the canonical organization, in both directions', () => {
  const org = model(readFileSync(CANONICAL))
  const employees = JSON.parse(readFileSync(EMPLOYEES, 'utf8'))
  assert.deepEqual(projectEmployees(org, employees, MIGRATION), { errors: [], changes: [] })
  const migrated = migrateEmployees(employees, MIGRATION)
  const diff = diffMethod(migrated.model, org)
  assert.deepEqual(diff.roles, { added: [], removed: [], modified: [] })
  assert.deepEqual(diff.interfaces.added, ['ceo-by-epsilon'])
})

const sample = () => ({
  schema_version: 1,
  employees: [
    {
      id: 'lead',
      firstName: 'Ada',
      lastName: 'Lane',
      role: 'Lead',
      reportsTo: 'Nate Houk (Founder)',
      bot: 'b1'
    },
    {
      id: 'dev',
      firstName: 'Bo',
      lastName: 'Marsh',
      role: 'Engineer',
      reportsTo: 'Ada Lane (Lead)',
      bot: 'b2'
    }
  ]
})

test('migration resolves display text to IDs once and keeps the IDs', () => {
  const { model: migrated } = migrateEmployees(sample(), MIGRATION)
  assert.deepEqual(JSON.parse(serializeMethod(migrated)), {
    version: '0.1',
    org: 'epsilon',
    roles: {
      dev: { name: 'Bo Marsh', title: 'Engineer', reportsTo: 'lead' },
      lead: { name: 'Ada Lane', title: 'Lead', reportsTo: 'owner' },
      owner: { name: 'Nate Houk', title: 'Founder', escalation: 'important-only' }
    },
    interfaces: {}
  })
  assert.deepEqual(validateMethod(serializeMethod(migrated)).errors, [])
})

test('migration blocks on unmapped, unresolved or ambiguous data', () => {
  const blocked = (change) => {
    const data = sample()
    change(data)
    return migrateEmployees(data, MIGRATION).errors.map((error) => `${error.code} ${error.pointer}`)
  }
  assert.deepEqual(
    blocked((data) => (data.employees[1].clearance = 'top')),
    ['E_MIGRATE_UNMAPPED_FIELD /employees/1']
  )
  assert.deepEqual(
    blocked((data) => (data.employees[1].reportsTo = 'Ada Lane (Boss)')),
    ['E_MIGRATE_UNRESOLVED /employees/1/reportsTo']
  )
  assert.deepEqual(
    blocked((data) => delete data.employees[1].reportsTo),
    ['E_MIGRATE_NO_MANAGER /employees/1/reportsTo']
  )
  assert.deepEqual(
    blocked((data) => (data.employees[1].id = 'owner')),
    ['E_MIGRATE_ID /employees/1']
  )
  assert.deepEqual(
    blocked((data) => (data.employees[1].id = '9lives')),
    ['E_MIGRATE_ID /employees/1']
  )
  assert.deepEqual(
    blocked((data) =>
      data.employees.push({ ...data.employees[0], id: 'twin', reportsTo: 'Ada Lane (Lead)' })
    ),
    ['E_MIGRATE_AMBIGUOUS /employees/1/reportsTo', 'E_MIGRATE_AMBIGUOUS /employees/2/reportsTo']
  )
  assert.deepEqual(
    blocked((data) => (data.schema_version = 2)),
    ['E_MIGRATE_SCHEMA ']
  )
  assert.deepEqual(migrateEmployees(sample(), { org: 'epsilon' }).errors, [
    { code: 'E_MIGRATE_CONFIG', pointer: '' }
  ])
})

test('the employee projection only ever derives role and reportsTo', () => {
  const data = sample()
  const { model: org } = migrateEmployees(data, MIGRATION)
  org.roles.get('lead').title = 'Director'
  const { errors, changes } = projectEmployees(org, data, MIGRATION)
  assert.deepEqual(errors, [])
  assert.deepEqual(changes, [
    { id: 'lead', field: 'role', from: 'Lead', to: 'Director' },
    { id: 'dev', field: 'reportsTo', from: 'Ada Lane (Lead)', to: 'Ada Lane (Director)' }
  ])
  org.roles.set('ghost', {
    name: 'No One',
    title: 'Ghost',
    reportsTo: 'lead',
    escalation: 'routine'
  })
  data.employees[1].id = 'other'
  assert.deepEqual(
    projectEmployees(org, data, MIGRATION).errors.map((error) => `${error.code} ${error.pointer}`),
    [
      'E_SYNC_MISSING_ROLE /employees/1',
      'E_SYNC_MISSING_EMPLOYEE /roles/dev',
      'E_SYNC_MISSING_EMPLOYEE /roles/ghost'
    ]
  )
})

test('render shows every role once and keeps interfaces out of the tree', () => {
  const org = model(readFileSync(CANONICAL))
  const tree = renderText(org)
  assert.match(tree, /internal render, not for publication/)
  for (const [id, role] of org.roles) {
    assert.equal(tree.split(`${role.name} — ${role.title} [${id}]`).length, 2)
  }
  const [reporting, interfaces] = tree.split('Interfaces')
  assert.equal(reporting.includes('CEO by Epsilon'), false)
  assert.match(interfaces, /CEO by Epsilon \[ceo-by-epsilon\] → Octavia Sterling \[ceo\]/)
  assert.match(tree, /^Nate Houk — Founder \[owner\] \(important-only\)$/m)
  assert.match(tree, /^├─ Octavia Sterling — President of Epsilon \[ceo\]$/m)
  assert.match(tree, /^│ {2}└─ Pepper Quill — Chief of Staff \[personal-assistant\]$/m)
  const chart = renderMermaid(org)
  assert.equal(chart.match(/ --> /g).length, org.roles.size - 1)
  assert.match(chart, /i_ceo_by_epsilon\(\["CEO by Epsilon"\]\) -\.-> r_ceo/)
  assert.match(chart, /r_p_np_oracle\["P=NP Oracle<br\/>Chairman of the board"\]/)
  const hostile = model(edit((document) => (document.roles.pepper.name = 'A "B" <c> & #d')))
  assert.match(renderMermaid(hostile), /r_pepper\["A #34;B#34; #60;c#62; #38; #35;d<br\/>/)
})

test('a public render needs an allowlist that leaves no gap', () => {
  const org = model(EXAMPLE)
  const allow = (roles, interfaces = [], extra = {}) =>
    applyAllowlist(org, text({ version: '0.1', org: 'epsilon', roles, interfaces, ...extra }))
  const narrowed = allow(['owner', 'octavia'], ['ceo'])
  assert.deepEqual([...narrowed.model.roles.keys()], ['owner', 'octavia'])
  assert.equal(renderText(narrowed.model, { isPublic: true }).includes('Pepper'), false)
  assert.deepEqual(allow(['owner', 'pepper']).errors, [
    { code: 'E_ALLOWLIST_GAP', pointer: '/roles/pepper' }
  ])
  assert.deepEqual(allow(['owner'], ['ceo']).errors, [
    { code: 'E_ALLOWLIST_GAP', pointer: '/interfaces/ceo' }
  ])
  assert.deepEqual(allow(['owner', 'nobody']).errors, [
    { code: 'E_ALLOWLIST_UNKNOWN', pointer: '/roles', member: 1 }
  ])
  assert.deepEqual(allow(['owner', 'owner']).errors, [
    { code: 'E_ALLOWLIST_UNKNOWN', pointer: '/roles', member: 1 }
  ])
  assert.deepEqual(allow([]).errors, [{ code: 'E_ALLOWLIST_FORMAT', pointer: '/roles' }])
  assert.deepEqual(allow(['owner'], [], { note: 'x' }).errors, [
    { code: 'E_ALLOWLIST_FORMAT', pointer: '' }
  ])
  assert.deepEqual(
    applyAllowlist(org, text({ version: '0.1', org: 'other', roles: ['owner'], interfaces: [] }))
      .errors,
    [{ code: 'E_ALLOWLIST_ORG', pointer: '/org' }]
  )
})

test('the command line exits 0 on success, 1 on an invalid document and 2 on a usage or input error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'epsilon-method-'))
  try {
    const good = join(dir, 'good.method')
    const bad = join(dir, 'bad.method')
    const allowlist = join(dir, 'allow.json')
    writeFileSync(good, EXAMPLE)
    writeFileSync(
      bad,
      edit((document) => (document.roles.pepper.reportsTo = 'nobody'))
    )
    writeFileSync(
      allowlist,
      text({ version: '0.1', org: 'epsilon', roles: ['owner', 'octavia'], interfaces: [] })
    )
    const run = (...args) => {
      let out = ''
      const code = main(args, (chunk) => {
        out += chunk
      })
      return { code, out }
    }
    assert.deepEqual(run('validate', good), { code: 0, out: 'valid\n' })
    assert.deepEqual(run('validate', bad), {
      code: 1,
      out: 'file E_REF_UNKNOWN "/roles/pepper/reportsTo"\n'
    })
    assert.deepEqual(JSON.parse(run('validate', bad, '--json').out), {
      ok: false,
      errors: [{ file: 'file', code: 'E_REF_UNKNOWN', pointer: '/roles/pepper/reportsTo' }]
    })
    assert.deepEqual(run('diff', good, good), { code: 0, out: 'no changes\n' })
    assert.deepEqual(run('diff', good, bad), {
      code: 1,
      out: 'new E_REF_UNKNOWN "/roles/pepper/reportsTo"\n'
    })
    assert.equal(run('render', good).code, 0)
    assert.equal(run('render', good, '--format', 'mermaid').out.includes('flowchart TD'), true)
    assert.equal(
      run('render', good, '--public', '--allowlist', allowlist).out.includes('Pepper'),
      false
    )
    assert.deepEqual(JSON.parse(run('route', good, '--escalate-from', 'octavia').out), {
      deliver: false,
      code: 'HELD_FOR_REVIEW',
      recipient: 'owner'
    })
    assert.equal(
      run('check-employees', CANONICAL, EMPLOYEES, join(DIR, 'migration.json')).out,
      'in sync\n'
    )
    const stderr = process.stderr.write
    process.stderr.write = () => true
    try {
      assert.equal(run('validate', join(dir, 'missing.method')).code, 2)
      assert.equal(run('validate').code, 2)
      assert.equal(run('render', good, '--public').code, 2)
      assert.equal(run('render', good, '--format', 'svg').code, 2)
      assert.equal(run('route', good).code, 2)
      assert.equal(run('publish', good).code, 2)
      assert.equal(run('validate', good, '--write').code, 2)
      writeFileSync(allowlist, '{not json')
      assert.equal(run('from-employees', allowlist, join(DIR, 'migration.json')).code, 2)
    } finally {
      process.stderr.write = stderr
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
