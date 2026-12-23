// Remember repeatable deployment refusals per app version; host-fixable settings must be reprobed.

export class EkidHostUnsupportedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EkidHostUnsupportedError'
  }
}

export class EkidArtifactsUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EkidArtifactsUnavailableError'
  }
}

export class EkidStdioBridgeUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EkidStdioBridgeUnavailableError'
  }
}

export const EKID_TUNNEL_UNAVAILABLE_REASON = 'ssh_tunnel_unavailable'
export const EKID_WINDOWS_LAUNCH_REFUSED_CODE = 'ekid_windows_launch_refused'
export const EKID_WINDOWS_COMMAND_LINE_UNSAFE_CODE = 'ekid_windows_command_line_unsafe'

export type EkidHostUnavailableReason =
  | 'unsupported_host'
  | 'artifacts_unavailable'
  | 'libc_unidentified'
  | 'runtime_self_test'
  | 'runtime_noexec'
  | 'windows_build_unsupported'
  | 'windows_no_extractor'
  | 'security_software'
  | 'native_preflight'
  | typeof EKID_TUNNEL_UNAVAILABLE_REASON

const UNAVAILABLE_BY_ERROR_NAME: Record<string, EkidHostUnavailableReason> = {
  EkidHostUnsupportedError: 'unsupported_host',
  EkidArtifactsUnavailableError: 'artifacts_unavailable',
  EkidRemoteLaunchUnsupportedError: 'unsupported_host',
  UnidentifiedHostLibcError: 'libc_unidentified',
  RemoteNodeRuntimeSelfTestError: 'runtime_self_test',
  RemoteNodeRuntimeNoexecError: 'runtime_noexec',
  RemoteWindowsBuildUnsupportedError: 'windows_build_unsupported',
  RemoteNodeRuntimeNoExtractorError: 'windows_no_extractor',
  RemoteNodeRuntimeSecurityModifiedError: 'security_software',
  EkidStdioBridgeUnavailableError: EKID_TUNNEL_UNAVAILABLE_REASON,
  EkidWindowsLaunchRefusedError: 'unsupported_host',
  EkidWindowsCommandLineError: 'unsupported_host'
}

// Native preflight, PTY self-test and permanent Windows refusals repeat; transient races do not.
const UNAVAILABLE_BY_DEFERRAL_CODE: Record<string, EkidHostUnavailableReason> = {
  ekid_candidate_preflight_failed: 'native_preflight',
  ekid_activation_pty_self_test_failed: 'native_preflight',
  [EKID_WINDOWS_LAUNCH_REFUSED_CODE]: 'unsupported_host',
  [EKID_WINDOWS_COMMAND_LINE_UNSAFE_CODE]: 'unsupported_host'
}

// Reprobed on every connect, so fixing or upgrading the host needs no new EpsilonKit version.
const FIXABLE_ON_HOST: ReadonlySet<string> = new Set<EkidHostUnavailableReason>([
  'runtime_noexec',
  'windows_build_unsupported',
  'windows_no_extractor'
])

export function isEkidHostUnavailableFixableOnHost(reason: string): boolean {
  return FIXABLE_ON_HOST.has(reason)
}

export function ekidCandidateLaunchFailureCode(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  return code === EKID_WINDOWS_LAUNCH_REFUSED_CODE ||
    code === EKID_WINDOWS_COMMAND_LINE_UNSAFE_CODE
    ? code
    : 'ekid_candidate_launch_failed'
}

export function classifyEkidHostUnavailable(failure: unknown): EkidHostUnavailableReason | null {
  if (failure instanceof Error) {
    return UNAVAILABLE_BY_ERROR_NAME[failure.name] ?? null
  }
  if (failure && typeof failure === 'object' && 'code' in failure) {
    const code = failure.code
    return typeof code === 'string' ? (UNAVAILABLE_BY_DEFERRAL_CODE[code] ?? null) : null
  }
  return null
}
