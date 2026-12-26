#!/usr/bin/env node
// Command line for Epsilon Method files (RFC 0001). Every command is offline
// and read-only: it reads the named files and prints to stdout.
// Exit codes: 0 success, 1 invalid document, 2 invocation or I/O error.

import { readFileSync } from 'node:fs'
import { contact, diffMethod, escalate, formatDiff, validateMethod } from './method.mjs'
import { applyAllowlist, renderMermaid, renderText } from './render.mjs'
import { migrateEmployees, projectEmployees, serializeMethod } from './employees-bridge.mjs'

const USAGE = `usage:
  validate FILE [--json]
  diff OLD NEW [--json]
  render FILE [--format text|mermaid] [--public --allowlist FILE]
  route FILE (--to ID | --escalate-from ID) [--important] [--rationale TEXT]
  from-employees EMPLOYEES_JSON MIGRATION_JSON
  check-employees FILE EMPLOYEES_JSON MIGRATION_JSON [--json]
`

const VALUE_FLAGS = new Set(['format', 'allowlist', 'to', 'escalate-from', 'rationale'])
const BOOLEAN_FLAGS = new Set(['json', 'public', 'important'])

class UsageError extends Error {}

function parseArgs(args) {
  const flags = {}
  const files = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (!arg.startsWith('--')) {
      files.push(arg)
      continue
    }
    const name = arg.slice(2)
    if (BOOLEAN_FLAGS.has(name)) {
      flags[name] = true
    } else if (VALUE_FLAGS.has(name) && index + 1 < args.length) {
      index += 1
      flags[name] = args[index]
    } else {
      throw new UsageError()
    }
  }
  return { flags, files }
}

const describe = (label, error) =>
  [
    label,
    error.code,
    JSON.stringify(error.pointer),
    ...(error.member === undefined ? [] : [`member ${error.member}`]),
    ...(error.offset === undefined ? [] : [`offset ${error.offset}`])
  ].join(' ')

export function main(argv, write = (text) => process.stdout.write(text)) {
  const failures = []
  const read = (file) => readFileSync(file)
  const load = (label, file) => {
    const result = validateMethod(read(file))
    for (const error of result.errors) {
      failures.push({ file: label, ...error })
    }
    return result.model
  }
  const readJson = (file) => JSON.parse(read(file).toString('utf8'))
  const finish = (json, text) => {
    if (failures.length === 0) {
      write(text)
      return 0
    }
    write(
      json
        ? `${JSON.stringify({ ok: false, errors: failures }, null, 2)}\n`
        : `${failures.map((failure) => describe(failure.file, failure)).join('\n')}\n`
    )
    return 1
  }
  try {
    const [command, ...rest] = argv
    const { flags, files } = parseArgs(rest)
    const need = (count) => {
      if (files.length !== count) {
        throw new UsageError()
      }
    }
    if (command === 'validate') {
      need(1)
      load('file', files[0])
      return finish(
        flags.json,
        flags.json ? `${JSON.stringify({ ok: true, errors: [] })}\n` : 'valid\n'
      )
    }
    if (command === 'diff') {
      need(2)
      const before = load('old', files[0])
      const after = load('new', files[1])
      if (!before || !after) {
        return finish(flags.json)
      }
      const diff = diffMethod(before, after)
      return finish(
        flags.json,
        flags.json ? `${JSON.stringify(diff, null, 2)}\n` : formatDiff(diff)
      )
    }
    if (command === 'render') {
      need(1)
      const format = flags.format ?? 'text'
      // Why: public output without a reviewed allowlist is a usage error, not
      // a default; nothing is ever published from here either way.
      if (
        !['text', 'mermaid'].includes(format) ||
        Boolean(flags.public) !== Boolean(flags.allowlist)
      ) {
        throw new UsageError()
      }
      let model = load('file', files[0])
      if (model && flags.public) {
        const narrowed = applyAllowlist(model, read(flags.allowlist))
        for (const error of narrowed.errors ?? []) {
          failures.push({ file: 'allowlist', ...error })
        }
        model = narrowed.model
      }
      if (!model) {
        return finish(false)
      }
      const options = { isPublic: Boolean(flags.public) }
      return finish(
        false,
        format === 'mermaid' ? renderMermaid(model, options) : renderText(model, options)
      )
    }
    if (command === 'route') {
      need(1)
      if ((flags.to === undefined) === (flags['escalate-from'] === undefined)) {
        throw new UsageError()
      }
      const model = load('file', files[0])
      if (!model) {
        return finish(true)
      }
      const request = { important: flags.important === true, rationale: flags.rationale }
      const decision =
        flags.to === undefined
          ? escalate(model, flags['escalate-from'], request)
          : contact(model, flags.to, request)
      return finish(true, `${JSON.stringify(decision)}\n`)
    }
    if (command === 'from-employees') {
      need(2)
      const result = migrateEmployees(readJson(files[0]), readJson(files[1]))
      for (const error of result.errors ?? []) {
        failures.push({ file: 'employees', ...error })
      }
      return finish(false, result.model ? serializeMethod(result.model) : '')
    }
    if (command === 'check-employees') {
      need(3)
      const model = load('file', files[0])
      if (!model) {
        return finish(flags.json)
      }
      const result = projectEmployees(model, readJson(files[1]), readJson(files[2]))
      for (const error of result.errors) {
        failures.push({ file: 'employees', ...error })
      }
      if (failures.length > 0) {
        return finish(flags.json)
      }
      const text = flags.json
        ? `${JSON.stringify({ inSync: result.changes.length === 0, changes: result.changes }, null, 2)}\n`
        : result.changes.length === 0
          ? 'in sync\n'
          : `${result.changes.map((change) => `~ ${change.id} ${change.field}: ${change.from ?? '(none)'} -> ${change.to ?? '(none)'}`).join('\n')}\n`
      write(text)
      return result.changes.length === 0 ? 0 : 1
    }
    throw new UsageError()
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(USAGE)
      return 2
    }
    // Why: only the kind of failure is printed. A raw error message could
    // carry a path or a fragment of the file. Anything that is not an I/O or
    // input error is a bug and must surface.
    if (typeof error?.code === 'string' || error instanceof SyntaxError) {
      process.stderr.write(`cannot read input (${error.code ?? 'E_INPUT'})\n`)
      return 2
    }
    throw error
  }
}

if (process.argv[1] === import.meta.filename) {
  process.exitCode = main(process.argv.slice(2))
}
