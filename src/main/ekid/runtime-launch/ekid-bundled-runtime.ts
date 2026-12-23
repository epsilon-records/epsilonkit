import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { constants } from 'node:os'
import { spawnProcess } from '@orca/process-host'
import { isBunCompiledExecutable, resolveEkidInstallRoot } from '../host-runtime/ekid-app-paths'
import { EKID_EXIT_CONFIGURATION } from '../serve-startup/ekid-configuration-exit'
import {
  EKID_NODE_RUNTIME_MARKER_FILENAME,
  EKID_SERVER_TARGET_FILENAME,
  EKID_VERSION_FILENAME,
  ekidNodeRuntimeRelativePath
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { ekidStandaloneExecutable } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { NODE_RUNTIME_PIN, nodeRuntimeAsset } from '../../../shared/node-runtime/node-runtime-pin'

export class EkidBundledRuntimeError extends Error {}
export const EKID_BUNDLED_LAUNCHER_ENV = 'ORCA_BUNDLED_LAUNCHER_CHANNEL'

/** Null for unpackaged entries; reject torn/foreign runtime references in packaged slots. */
export function resolveBundledEkidRuntime(directory: string): string | null {
  const markerPath = join(directory, EKID_NODE_RUNTIME_MARKER_FILENAME)
  const targetPath = join(directory, EKID_SERVER_TARGET_FILENAME)
  const hasMarker = existsSync(markerPath)
  const hasTarget = existsSync(targetPath)
  if (!hasMarker && isBunCompiledExecutable()) {
    return join(directory, ekidStandaloneExecutable(process.platform))
  }
  if (!hasMarker && !hasTarget) {
    if (!existsSync(join(directory, EKID_VERSION_FILENAME))) {
      return null
    }
  }
  if (!hasTarget) {
    throw new EkidBundledRuntimeError('The bundled EpsilonKit runtime target is missing')
  }
  if (!hasMarker) {
    throw new EkidBundledRuntimeError('The bundled EpsilonKit runtime reference is missing')
  }
  const target = readFileSync(targetPath, 'utf8').trim()
  // Compat targets use the same Node version built for older glibc.
  const asset = nodeRuntimeAsset(target)
  if (!asset) {
    throw new EkidBundledRuntimeError(`The bundled EpsilonKit runtime target is invalid: ${target}`)
  }
  const executableSha256 = readFileSync(markerPath, 'utf8').trim()
  // Validate the exact runtime pin: this marker becomes a path segment.
  if (executableSha256 !== asset.executableSha256) {
    throw new EkidBundledRuntimeError(
      `The bundled EpsilonKit runtime reference does not name Node ${NODE_RUNTIME_PIN.version}`
    )
  }
  const runtime = join(directory, ...ekidNodeRuntimeRelativePath(target, executableSha256))
  if (!existsSync(runtime)) {
    throw new EkidBundledRuntimeError('The bundled EpsilonKit runtime is missing')
  }
  return runtime
}

export function resolveBundledEkidSlot(script = process.argv[1]): string {
  return resolveEkidInstallRoot(
    isBunCompiledExecutable(script) ? script : script && realpathSync(script)
  )
}

export function isRunningAsBundledEkidRuntime(directory: string): boolean {
  const runtime = resolveBundledEkidRuntime(directory)
  return runtime !== null && realpathSync(process.execPath) === realpathSync(runtime)
}

/** Reject substituted runtimes before opening profile state. */
export function assertEkidServerRuntime(): void {
  if (isBunCompiledExecutable()) {
    return
  }
  // Older node:sqlite builds truncate operation keys at the first NUL (nodejs/node#61954).
  const [major, minor] = process.versions.node.split('.').map(Number)
  const supported = (major === 24 && minor >= 16) || (major === 26 && minor >= 1) || major > 26
  if (!supported) {
    throw new EkidBundledRuntimeError(
      `The EpsilonKit server cannot use Node.js ${process.versions.node}. Use Node.js 24.16 or later in the 24.x line, or Node.js 26.1 or newer.`
    )
  }
  const directory = resolveBundledEkidSlot()
  const runtime = resolveBundledEkidRuntime(directory)
  if (runtime && !isRunningAsBundledEkidRuntime(directory)) {
    throw new EkidBundledRuntimeError(
      'Start the EpsilonKit server with its bundled Node.js runtime'
    )
  }
  if (runtime && process.versions.node !== NODE_RUNTIME_PIN.version) {
    throw new EkidBundledRuntimeError(
      `The bundled EpsilonKit runtime must be Node ${NODE_RUNTIME_PIN.version}`
    )
  }
}

/** Hand old service commands to pinned Node before they can open profile state. */
export function handoffToBundledEkid(): boolean {
  const script = process.argv[1]
  if (!script) {
    return false
  }
  const entry = realpathSync(script)
  const runtime = resolveBundledEkidRuntime(dirname(entry))
  if (!runtime) {
    return false
  }
  if (realpathSync(process.execPath) === realpathSync(runtime)) {
    if (process.versions.node !== NODE_RUNTIME_PIN.version) {
      throw new EkidBundledRuntimeError(
        `The bundled EpsilonKit runtime must be Node ${NODE_RUNTIME_PIN.version}`
      )
    }
    return false
  }
  const child = spawnProcess({
    program: runtime,
    args: [entry, ...process.argv.slice(2)],
    env: { ...process.env, [EKID_BUNDLED_LAUNCHER_ENV]: '1' },
    // Detach so Windows child jobs cannot kill the runtime before launcher-disconnect cleanup.
    detached: true,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc']
  })
  // Node resets nohup; stop through INT/TERM or owner loss instead.
  const ignoreHangup = (): void => {}
  if (process.platform !== 'win32') {
    process.on('SIGHUP', ignoreHangup)
  }
  const forwards = (['SIGINT', 'SIGTERM'] as const).map((signal) => {
    const forward = (): void => {
      if (process.platform === 'win32') {
        // Detached Windows children have their own console; disconnect allows durable shutdown.
        if (child.connected) {
          child.disconnect()
        }
      } else {
        child.kill(signal)
      }
    }
    process.on(signal, forward)
    return { signal, forward }
  })
  const cleanup = (): void => {
    process.off('SIGHUP', ignoreHangup)
    for (const { signal, forward } of forwards) {
      process.off(signal, forward)
    }
  }
  child.once('error', (error) => {
    cleanup()
    console.error('ekid: could not start the bundled runtime:', error.message)
    process.exit(EKID_EXIT_CONFIGURATION)
  })
  child.once('exit', (code, signal) => {
    cleanup()
    if (signal && process.platform !== 'win32') {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? (signal ? 128 + constants.signals[signal] : 1))
  })
  return true
}
