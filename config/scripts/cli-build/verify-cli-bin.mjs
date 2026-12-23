#!/usr/bin/env node

import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { resolveBuildSourceCommit } from '../build-identity/build-source-commit.mjs'

// Packager restamps channel version after compilation; compiled CLI’s commit pins official skill installs.
function buildOutPackageJson(version, commit) {
  return `${JSON.stringify(
    { name: 'epsilonkit-compiled-output', type: 'commonjs', private: true, version, commit },
    null,
    2
  )}\n`
}

export function verifyPackageCliBin({
  projectDir = path.resolve(import.meta.dirname, '../..', '..'),
  fixExecutable = false,
  fixPackageJson = false,
  sourceCommit,
  runHelp = false,
  smoke = false
} = {}) {
  const packageJsonPath = path.join(projectDir, 'package.json')
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  const binTarget = packageJson.bin?.epsilonkit
  if (typeof binTarget !== 'string' || binTarget.length === 0) {
    throw new Error('package.json must declare bin.epsilonkit')
  }

  const binPath = path.resolve(projectDir, binTarget)
  const stats = statSync(binPath)
  if (!stats.isFile()) {
    throw new Error(`bin.epsilonkit target is not a file: ${binTarget}`)
  }
  if (stats.size === 0) {
    throw new Error(`bin.epsilonkit target is empty: ${binTarget}`)
  }

  const content = readFileSync(binPath, 'utf8')
  if (!content.startsWith('#!/usr/bin/env node\n')) {
    throw new Error(`bin.epsilonkit target must start with a Node shebang: ${binTarget}`)
  }

  const outPackageJsonPath = path.join(projectDir, 'out', 'package.json')
  if (fixPackageJson) {
    mkdirSync(path.dirname(outPackageJsonPath), { recursive: true })
    writeFileSync(
      outPackageJsonPath,
      buildOutPackageJson(packageJson.version, sourceCommit),
      'utf8'
    )
  }
  let outPackageJson
  try {
    outPackageJson = JSON.parse(readFileSync(outPackageJsonPath, 'utf8'))
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      throw new Error(
        `compiled CLI package boundary is missing: ${path.relative(projectDir, outPackageJsonPath)}`
      )
    }
    throw error
  }
  if (outPackageJson.type !== 'commonjs') {
    throw new Error(
      `compiled CLI package boundary must declare type=commonjs: ${path.relative(
        projectDir,
        outPackageJsonPath
      )}`
    )
  }

  if (process.platform !== 'win32' && (stats.mode & 0o111) === 0) {
    if (!fixExecutable) {
      throw new Error(`bin.epsilonkit target is not executable: ${binTarget}`)
    }
    chmodSync(binPath, stats.mode | 0o755)
  }

  if (smoke) {
    smokeTest(binPath, packageJson.version)
  }
  if (runHelp) {
    execFileSync(process.execPath, [binPath, '--help'], {
      cwd: projectDir,
      stdio: 'ignore'
    })
  }

  return { binPath, outPackageJsonPath, size: statSync(binPath).size }
}

function smokeTest(binPath, version) {
  const home = mkdtempSync(path.join(tmpdir(), 'epsilonkit-smoke-'))
  try {
    const run = (...args) =>
      execFileSync(process.execPath, [binPath, ...args], {
        cwd: home,
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          HOME: home,
          USERPROFILE: home,
          EPSILONKIT_HOME: path.join(home, 'kit'),
          ORCA_BACKGROUND_LAUNCH: '1'
        },
        encoding: 'utf8',
        timeout: 15000
      })
    if (run('--version').trim() !== version || !run('--help').includes('worktree create')) {
      throw new Error('Unexpected EpsilonKit CLI version or help output')
    }
    const status = JSON.parse(run('status', '--json'))
    if (
      !status.ok ||
      status.result?.target?.kind !== 'local' ||
      status.result?.app?.running !== false ||
      status.result?.runtime?.state !== 'not_running'
    ) {
      throw new Error('Expected an inactive local runtime in a fresh EpsilonKit profile')
    }
    console.log('[cli-bin] offline version, help and isolated runtime status passed')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}
function main() {
  const args = new Set(process.argv.slice(2))
  const result = verifyPackageCliBin({
    fixExecutable: args.has('--fix-executable'),
    fixPackageJson: args.has('--fix-package-json'),
    sourceCommit: args.has('--fix-package-json') ? resolveBuildSourceCommit() : undefined,
    smoke: args.has('--smoke'),
    runHelp: args.has('--run-help')
  })
  console.log(
    `[cli-bin] verified ${path.relative(process.cwd(), result.binPath)} (${result.size} bytes)`
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
