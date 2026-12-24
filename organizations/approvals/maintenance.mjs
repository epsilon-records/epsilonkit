#!/usr/bin/env node
// Scheduled expiry + reminder job for the shared approval gate.
//
// The archive is the system of record and is owned by items 749/796/797, so
// this job does not ship a store. Point it at the archive adapter module with
// EPSILONKIT_ARCHIVE_MODULE (or --archive-module). That module must export
// createArchive() returning the archive port documented in gate.mjs. If the
// archive interface is not settled yet the job exits with a clear message
// instead of inventing one.
//
//   EPSILONKIT_ARCHIVE_MODULE=./my-archive.mjs node organizations/approvals/maintenance.mjs
//   node organizations/approvals/maintenance.mjs --lead-hours 24
import { parseArgs as parseNodeArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { DEFAULT_REMINDER_LEAD_HOURS, runMaintenance } from './gate.mjs';

export async function loadArchive(modulePath = process.env.EPSILONKIT_ARCHIVE_MODULE) {
  if (!modulePath) {
    throw new Error('no archive adapter configured: set EPSILONKIT_ARCHIVE_MODULE or pass --archive-module (archive is owned by items 749/796/797)');
  }
  const module = await import(pathToFileURL(resolve(modulePath)).href);
  if (typeof module.createArchive !== 'function') throw new Error(`archive adapter ${modulePath} must export createArchive()`);
  return module.createArchive();
}

export async function main(argv) {
  const { values } = parseNodeArgs({
    args: argv,
    options: {
      'archive-module': { type: 'string' },
      'lead-hours': { type: 'string' },
      at: { type: 'string' },
      'notify-cmd': { type: 'string' },
    },
    allowPositionals: false,
  });
  const now = values.at ? new Date(values.at) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error(`invalid --at: ${values.at}`);
  const leadHours = values['lead-hours'] !== undefined ? Number(values['lead-hours']) : DEFAULT_REMINDER_LEAD_HOURS;
  if (!Number.isFinite(leadHours) || leadHours < 0) throw new Error(`invalid --lead-hours: ${values['lead-hours']}`);
  const archive = await loadArchive(values['archive-module']);
  const notify = values['notify-cmd'] ? (request) => process.stdout.write(`reminder: ${request.requestId} expires ${request.expiresAt}\n`) : null;
  const result = await runMaintenance(archive, { now, leadHours, notify });
  console.log(JSON.stringify(result, null, 2));
  return result;
}

if (process.argv[1] && process.argv[1].endsWith('maintenance.mjs')) {
  main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exit(1); });
}
