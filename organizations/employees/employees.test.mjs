import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_FILE, EMAIL_DOMAIN, emailFor, hireEmployee, listEmployees, loadEmployees,
  saveEmployees, showEmployee, slugFor, updateEmployee, validateEmployees,
} from './employees.mjs';

const seed = () => ({ schema_version: 1, employees: [] });

test('seed records are valid and emails use firstname@madebyepsilon.com', () => {
  const data = loadEmployees(DEFAULT_FILE);
  assert.deepEqual(validateEmployees(data), []);
  for (const employee of data.employees) {
    assert.equal(EMAIL_DOMAIN, employee.email.split('@')[1]);
    assert.ok(employee.email.split('@')[0].length > 0);
  }
  // The owner-set exception: personal-assistant uses quill@madebyepsilon.com.
  const assistant = data.employees.find((e) => e.legacyBot === 'personal-assistant');
  assert.equal(assistant.email, 'quill@madebyepsilon.com');
  // Records are keyed by the stable Orca bot UUID, not the old handle.
  assert.match(assistant.bot, /^[0-9a-f-]{36}$/);
  assert.equal(assistant.orcaBotId, assistant.bot);
});

test('hire derives id/email/status and rejects duplicates', () => {
  const data = seed();
  const hired = hireEmployee(data, { firstName: 'Ada', lastName: 'Lovelace', role: 'Engineer', model: 'fable 5.2', bot: '11111111-2222-3333-4444-555555555555', legacyBot: 'ada' });
  assert.equal(hired.id, 'ada-lovelace');
  assert.equal(hired.email, 'ada@madebyepsilon.com');
  assert.equal(hired.status, 'hired');
  assert.deepEqual(validateEmployees(data), []);
  assert.throws(() => hireEmployee(data, { firstName: 'Ada', lastName: 'Lovelace' }));
  assert.throws(() => hireEmployee(data, { firstName: 'Ada', lastName: 'Byron', email: 'ada@madebyepsilon.com' }));
});

test('names, email domain and status are validated', () => {
  assert.equal(slugFor('Grace Brewster Hopper'), 'grace-brewster-hopper');
  const data = seed();
  const hired = hireEmployee(data, { firstName: 'Grace', lastName: 'Hopper', bot: '11111111-2222-3333-4444-666666666666' });
  assert.throws(() => updateEmployee(data, hired.id, { email: 'grace@example.com' }));
  assert.throws(() => updateEmployee(data, hired.id, { status: 'fired' }));
  assert.throws(() => updateEmployee(data, hired.id, { firstName: '123' }));
  updateEmployee(data, hired.id, { middleName: 'Brewster', status: 'active' });
  assert.equal(showEmployee(data, hired.id).middleName, 'Brewster');
  assert.equal(showEmployee(data, 'grace@madebyepsilon.com').id, hired.id);
});

test('unknown fields and duplicates are rejected', () => {
  const data = seed();
  data.employees.push({ id: 'bad', firstName: 'A', lastName: 'B', email: 'a@madebyepsilon.com', bot: 'a', role: 'x', model: 'y', status: 'active', startedAt: '2026-01-01', salary: 1 });
  assert.ok(validateEmployees(data).length > 0);
  const dup = { schema_version: 1, employees: [
    { id: 'a', firstName: 'A', lastName: 'B', email: 'a@madebyepsilon.com', bot: '11111111-2222-3333-4444-888888888888', role: 'x', model: 'y', status: 'active', startedAt: '2026-01-01' },
    { id: 'a', firstName: 'C', lastName: 'D', email: 'c@madebyepsilon.com', bot: '11111111-2222-3333-4444-999999999999', role: 'x', model: 'y', status: 'active', startedAt: '2026-01-01' },
  ] };
  assert.ok(validateEmployees(dup).some((e) => e.includes('duplicate employee id')));
});

test('mutations persist atomically with audit events', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ek-emp-'));
  try {
    const file = join(dir, 'employees.json');
    writeFileSync(file, JSON.stringify(seed()));
    const data = loadEmployees(file);
    const hired = hireEmployee(data, { firstName: 'Alan', lastName: 'Turing', role: 'Researcher', bot: '11111111-2222-3333-4444-777777777777' });
    saveEmployees(data, file, { type: 'employee.hired', subject: { id: hired.id } }, join(dir, 'events.jsonl'));
    assert.equal(listEmployees(loadEmployees(file)).length, 1);
    const events = readFileSync(join(dir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(events.at(-1).type, 'employee.hired');
    assert.ok(events.at(-1).id && events.at(-1).at);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pay is rejected because this repository is public', () => {
  assert.doesNotMatch(readFileSync(DEFAULT_FILE, 'utf8'), /salary(Usd|Note)|equity(Percent|Extra)/);
  const data = loadEmployees(DEFAULT_FILE);
  data.employees[0].compensation = {};
  assert.match(validateEmployees(data).join(), /must not include compensation/);
});
