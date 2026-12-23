import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createElectronHomeIsolation } from '../electron-fixtures/electron-home-isolation'

const execFileAsync = promisify(execFile)
const RUNTIME_METADATA_FILE = 'epsilonkit-runtime.json'
let epsilonkitDevUserDataPath: string | null = null
let epsilonkitServeProcess: ChildProcess | null = null
let epsilonkitServeStdout = ''
let epsilonkitServeStderr = ''

export type CliResult = {
  stdout: string
  stderr: string
}

type RunEpsilonKitCliOptions = {
  retryMissingRuntimeMetadata?: boolean
}

export async function runEpsilonKitCli(
  args: string[],
  options: RunEpsilonKitCliOptions = {}
): Promise<CliResult> {
  try {
    return await runEpsilonKitCliOnce(args)
  } catch (error) {
    if (
      options.retryMissingRuntimeMetadata !== false &&
      isMissingRuntimeMetadataError(args, error)
    ) {
      // Windows can lose the dev runtime while launching the fixture app; reopen once before the desktop action.
      await ensureEpsilonKitRuntimeLaunched()
      return await runEpsilonKitCliOnce(args)
    }
    throw error
  }
}

async function runEpsilonKitCliOnce(args: string[]): Promise<CliResult> {
  const devCli = join(process.cwd(), 'config/scripts/development/launch/eki-dev.mjs')
  const command = process.env.ORCA_COMPUTER_CLI ?? process.execPath
  const cliArgs = process.env.ORCA_COMPUTER_CLI ? args : [devCli, ...args]
  const env = process.env.ORCA_COMPUTER_CLI
    ? { ...process.env }
    : await createComputerE2ERuntimeEnv()
  try {
    const result = await execFileAsync(command, cliArgs, {
      env,
      maxBuffer: 20 * 1024 * 1024
    })
    return { stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    if (error && typeof error === 'object' && 'stdout' in error && 'stderr' in error) {
      const output = error as { message: string; stdout: string; stderr: string }
      throw new Error(`${output.message}\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`)
    }
    throw error
  }
}

export async function ensureEpsilonKitRuntimeLaunched(): Promise<void> {
  if (!process.env.ORCA_COMPUTER_CLI && process.platform === 'win32') {
    await ensureEpsilonKitRuntimeServed()
    return
  }
  await runEpsilonKitCli(['open', '--json'], { retryMissingRuntimeMetadata: false })
  await waitForEpsilonKitRuntimeReady()
}

export async function stopEpsilonKitRuntime(): Promise<void> {
  const processToStop = epsilonkitServeProcess
  if (!processToStop?.pid) {
    return
  }
  epsilonkitServeProcess = null
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/PID', String(processToStop.pid), '/T', '/F'])
    } catch {
      // The foreground test runtime may already have exited.
    }
    return
  }
  processToStop.kill()
}

export function parseJsonOutput<T>(stdout: string): T {
  return JSON.parse(stdout) as T
}

async function getComputerE2eEpsilonKitDevUserDataPath(): Promise<string> {
  if (!epsilonkitDevUserDataPath) {
    // Use a fresh profile so a retained dev runtime cannot execute stale provider code.
    epsilonkitDevUserDataPath = await mkdtemp(join(tmpdir(), 'epsilonkit-computer-runtime-'))
  }
  return epsilonkitDevUserDataPath
}

async function waitForEpsilonKitRuntimeReady(): Promise<void> {
  const userDataPath = await getComputerE2eEpsilonKitDevUserDataPath()
  const metadataPath = join(userDataPath, RUNTIME_METADATA_FILE)
  const deadline = Date.now() + 15000
  let lastError: unknown = null

  while (Date.now() < deadline) {
    try {
      await access(metadataPath)
      const status = parseJsonOutput<{
        result: { runtime: { reachable: boolean } }
      }>(
        (await runEpsilonKitCli(['status', '--json'], { retryMissingRuntimeMetadata: false }))
          .stdout
      )
      if (status.result.runtime.reachable) {
        return
      }
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }

  const detail = [
    lastError instanceof Error ? `Last error: ${lastError.message}` : null,
    epsilonkitServeStdout.trim() ? `serve stdout: ${epsilonkitServeStdout.trim()}` : null,
    epsilonkitServeStderr.trim() ? `serve stderr: ${epsilonkitServeStderr.trim()}` : null
  ]
    .filter(Boolean)
    .join(' ')
  throw new Error(`EpsilonKit runtime metadata was not ready at ${metadataPath}.${detail}`)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureEpsilonKitRuntimeServed(): Promise<void> {
  if (!epsilonkitServeProcess || epsilonkitServeProcess.exitCode !== null) {
    const devCli = join(process.cwd(), 'config/scripts/development/launch/eki-dev.mjs')
    const env = await createComputerE2ERuntimeEnv()
    epsilonkitServeStdout = ''
    epsilonkitServeStderr = ''
    epsilonkitServeProcess = spawn(process.execPath, [devCli, 'serve', '--no-pairing', '--json'], {
      env,
      windowsHide: true
    })
    epsilonkitServeProcess.stdout?.on('data', (chunk) => {
      epsilonkitServeStdout += String(chunk)
    })
    epsilonkitServeProcess.stderr?.on('data', (chunk) => {
      epsilonkitServeStderr += String(chunk)
    })
    epsilonkitServeProcess.once('exit', () => {
      epsilonkitServeProcess = null
    })
    process.once('exit', () => {
      epsilonkitServeProcess?.kill()
    })
  }
  await waitForEpsilonKitRuntimeReady()
}

async function createComputerE2ERuntimeEnv(): Promise<NodeJS.ProcessEnv> {
  const userDataDir =
    process.env.ORCA_DEV_USER_DATA_PATH ?? (await getComputerE2eEpsilonKitDevUserDataPath())
  // Strip ELECTRON_RUN_AS_NODE or the Electron child runs as plain Node.
  const { ELECTRON_RUN_AS_NODE: _electronRunAsNode, ...inheritedEnv } = process.env
  void _electronRunAsNode
  const isolation = createElectronHomeIsolation({
    inheritedEnv,
    launchEnv: {},
    extraEnv: {},
    userDataDir
  })
  return {
    ...isolation.env,
    // Keep CLI and Electron on the same runtime metadata while fixture HOME/Codex isolation remains in force.
    ORCA_DEV_USER_DATA_PATH: userDataDir
  }
}

function isMissingRuntimeMetadataError(args: string[], error: unknown): boolean {
  if (args[0] !== 'computer') {
    return false
  }
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return false
  }
  const message = String((error as { message?: unknown }).message)
  return (
    message.includes('"code": "runtime_unavailable"') &&
    message.includes('Could not read EpsilonKit runtime metadata')
  )
}
