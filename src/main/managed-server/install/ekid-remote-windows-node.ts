// SSH DefaultShell may be cmd.exe, PowerShell or Git Bash; commands must parse identically across all three.
import { currentEkidFence } from '../activation/ekid-activation-fence-scope'
import { EKID_WINDOWS_FENCE_ARG } from '../host-state/ekid-windows-host-fence-ops'
import {
  EKID_NODE_RUNTIME_DIR_PREFIX,
  EKID_NODE_RUNTIME_WINDOWS_EXECUTABLE,
  EKID_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import {
  pinnedNodeRuntimeAsset,
  type NodeRuntimeTarget
} from '../../../shared/node-runtime/node-runtime-pin'
import { randomUUID } from 'node:crypto'
import type { EkidHostTransport } from './ekid-host-transport'
import {
  execCommand,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import {
  joinRemotePath,
  normalizeWindowsRemotePath,
  remoteDirname,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { quotePowerShellLiteral as powerShellLiteral } from '../../../shared/shell/launch/powershell-native-argument'
import { EKID_WINDOWS_COMMAND_LINE_UNSAFE_CODE } from '../../ekid/diagnostics/ekid-host-unavailable'
import {
  EKID_WINDOWS_HOST_SCRIPT,
  EKID_WINDOWS_HOST_SCRIPT_FILENAME,
  EKID_WINDOWS_HOST_SCRIPT_PRESENT,
  type EkidWindowsHostOp
} from '../host-state/ekid-windows-host-script'

const BARE_EXECUTABLE = /^[A-Za-z]:\/[A-Za-z0-9._+~/-]+$/u
// Leading digits are quoted: PowerShell would read `1e5` as a number and pass `100000`.
const BARE_ARGUMENT = /^[A-Za-z-][A-Za-z0-9._:+/=-]*$/u
// Match absolute drive paths and ordinary UNC shares without rewriting device prefixes or arbitrary strings.
const WINDOWS_PATH_ARGUMENT =
  /^(?:[A-Za-z]:[/\\]|(?:\\\\|\/\/)(?![?.](?:[/\\]|$))[^/\\]+[/\\][^/\\]+(?:[/\\]|$))/u
// cmd.exe expands %; PowerShell expands $, backticks and typographic quotes inside double quotes.
const UNQUOTABLE = /["%$`\r\n\u201C\u201D\u201E\u2018\u2019\u201A\u201B]/u

export class EkidWindowsCommandLineError extends Error {
  readonly code = EKID_WINDOWS_COMMAND_LINE_UNSAFE_CODE
  constructor(value: string) {
    super(
      `EpsilonKit cannot pass ${JSON.stringify(value)} to node.exe on this Windows host: it contains ` +
        'a character cmd.exe or PowerShell would expand.'
    )
    this.name = 'EkidWindowsCommandLineError'
  }
}

function hasUnsafeCharacter(value: string): boolean {
  return value.includes('\0') || UNQUOTABLE.test(value)
}

function normalizeWindowsArgument(value: string): string {
  return WINDOWS_PATH_ARGUMENT.test(value) ? normalizeWindowsRemotePath(value) : value
}

function quotedArgument(value: string): string {
  if (BARE_ARGUMENT.test(value)) {
    return value
  }
  // A trailing backslash would escape the closing quote for CommandLineToArgvW.
  if (value === '' || hasUnsafeCharacter(value) || value.endsWith('\\')) {
    throw new EkidWindowsCommandLineError(value)
  }
  return `"${value}"`
}

function isStandaloneWindowsEkidExecutable(program: string): boolean {
  const lower = program.toLowerCase()
  return lower === 'ekid.exe' || lower.endsWith('/ekid.exe')
}

export function ekidWindowsNodeCommandLine(executable: string, args: readonly string[]): string {
  const program = normalizeWindowsRemotePath(executable)
  const normalizedArgs = args.map(normalizeWindowsArgument)
  const standalone = isStandaloneWindowsEkidExecutable(program)
  const argv = normalizedArgs.map(quotedArgument)
  if (!standalone && BARE_EXECUTABLE.test(program)) {
    return [program, ...argv].join(' ')
  }
  // The inner line is single-quoted PowerShell inside one double-quoted argument both shells keep.
  for (const value of [program, ...normalizedArgs]) {
    if (value === '' || hasUnsafeCharacter(value)) {
      throw new EkidWindowsCommandLineError(value)
    }
  }
  // Compiled standalone Bun binaries honor BUN_BE_BUN/BUN_OPTIONS; scrub both across cmd.exe & PowerShell.
  const scrubPrefix = standalone
    ? ['Remove-Item', 'Env:BUN_BE_BUN,Env:BUN_OPTIONS', '-ErrorAction', 'SilentlyContinue;']
    : []
  const inner = [...scrubPrefix, '&', ...[program, ...normalizedArgs].map(powerShellLiteral)].join(
    ' '
  )
  return `powershell.exe -NoProfile -NonInteractive -Command "${inner}"`
}

export function ekidRemoteBaseDir(host: RemoteHostPlatform, remoteHome: string): string {
  return joinRemotePath(host, remoteHome, RELAY_REMOTE_DIR)
}

export function ekidWindowsBaseDir(host: RemoteHostPlatform, slotDir: string): string {
  return remoteDirname(slotDir, host)
}

export function ekidWindowsPinnedNodePath(host: RemoteHostPlatform, baseDir: string): string {
  const target: NodeRuntimeTarget = host.arch === 'arm64' ? 'win32-arm64' : 'win32-x64'
  return joinRemotePath(
    host,
    baseDir,
    EKID_RUNTIMES_DIRNAME,
    `${EKID_NODE_RUNTIME_DIR_PREFIX}${pinnedNodeRuntimeAsset(target).executableSha256}`,
    EKID_NODE_RUNTIME_WINDOWS_EXECUTABLE
  )
}

function ekidWindowsHostScriptPath(host: RemoteHostPlatform, baseDir: string): string {
  return joinRemotePath(host, baseDir, EKID_WINDOWS_HOST_SCRIPT_FILENAME)
}

export function ekidWindowsHostOpCommand(
  host: RemoteHostPlatform,
  baseDir: string,
  op: EkidWindowsHostOp,
  args: readonly string[]
): string {
  const fence = currentEkidFence()
  return ekidWindowsNodeCommandLine(ekidWindowsPinnedNodePath(host, baseDir), [
    ekidWindowsHostScriptPath(host, baseDir),
    ...(fence ? [EKID_WINDOWS_FENCE_ARG, fence.lockDir, fence.token] : []),
    op,
    ...args
  ])
}

export function ekidWindowsSlotOpCommand(
  host: RemoteHostPlatform,
  slotDir: string,
  op: EkidWindowsHostOp,
  args: readonly string[]
): string {
  return ekidWindowsHostOpCommand(host, ekidWindowsBaseDir(host, slotDir), op, args)
}

export function ekidWindowsHomeOpCommand(
  host: RemoteHostPlatform,
  remoteHome: string,
  op: EkidWindowsHostOp,
  args: readonly string[]
): string {
  return ekidWindowsHostOpCommand(host, ekidRemoteBaseDir(host, remoteHome), op, args)
}

const stagedHostScripts = new WeakMap<EkidHostTransport, Set<string>>()

/** Content-addressed scripts publish atomically so concurrent readers never see truncated code. */
export async function installEkidWindowsHostScript(
  target: { conn: EkidHostTransport; host: RemoteHostPlatform; signal?: AbortSignal },
  baseDir: string
): Promise<void> {
  const scriptPath = ekidWindowsHostScriptPath(target.host, baseDir)
  const staged = stagedHostScripts.get(target.conn) ?? new Set<string>()
  stagedHostScripts.set(target.conn, staged)
  if (staged.has(scriptPath)) {
    return
  }
  // Run staged host-script ops rather than inline code.
  const runOp = async (
    script: string,
    op: EkidWindowsHostOp,
    args: string[]
  ): Promise<boolean> => {
    const command = ekidWindowsNodeCommandLine(ekidWindowsPinnedNodePath(target.host, baseDir), [
      script,
      op,
      ...args
    ])
    const answer = await execCommand(target.conn, command, {
      wrapCommand: false,
      signal: target.signal
    }).catch((error: unknown) => {
      if (
        op !== 'script-present' ||
        target.signal?.aborted ||
        (error instanceof Error && error.name === 'AbortError') ||
        isUnconfirmedSshCommandTermination(error)
      ) {
        throw error
      }
      return ''
    })
    return answer.trim().split(/\r?\n/u).at(-1) === EKID_WINDOWS_HOST_SCRIPT_PRESENT
  }
  if (!(await runOp(scriptPath, 'script-present', []))) {
    const partial = `${scriptPath}.${randomUUID()}.partial`
    await target.conn.writeFile(partial, EKID_WINDOWS_HOST_SCRIPT, {
      hostPlatform: target.host,
      signal: target.signal
    })
    if (!(await runOp(partial, 'script-install', [scriptPath]))) {
      throw new Error(`Could not stage the ekid host script at ${scriptPath}.`)
    }
  }
  staged.add(scriptPath)
}

export function readEkidWindowsEncodedAnswer(output: string, marker: string): string | null {
  const line = output
    .split(/\r?\n/u)
    .map((candidate) => candidate.trim())
    .findLast((candidate) => candidate === marker || candidate.startsWith(`${marker} `))
  if (line === undefined) {
    return null
  }
  const encoded = line.slice(marker.length).trim()
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded)) {
    return null
  }
  return Buffer.from(encoded, 'base64').toString('utf8')
}
