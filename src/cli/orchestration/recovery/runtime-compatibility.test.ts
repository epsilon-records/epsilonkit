import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveCompatibilityCliCommand,
  resolvePackagedWindowsCompatibilityCommand,
  withInvokedCliCommandInNextStep
} from './runtime-compatibility'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resolvePackagedWindowsCompatibilityCommand', () => {
  it('accepts the packaged launcher path a shared tool process publishes', () => {
    vi.stubEnv('ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv(
      'ORCA_CLI_COMMAND',
      'C:\\Users\\alice\\AppData\\Local\\Programs\\epsilonkit\\resources\\bin\\epsilonkit.exe'
    )
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('epsilonkit')
  })

  it('accepts a POSIX epsilonkit-ide path', () => {
    vi.stubEnv('ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('ORCA_CLI_COMMAND', '/opt/stably-epsilonkit/epsilonkit-ide')
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('epsilonkit-ide')
  })

  it('accepts mixed-case Windows executable basenames', () => {
    vi.stubEnv('ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('ORCA_CLI_COMMAND', 'C:\\Program Files\\EpsilonKit\\resources\\bin\\EpsilonKit.exe')
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('epsilonkit')
  })

  it('still refuses anything that is not the EpsilonKit launcher', () => {
    vi.stubEnv('ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('ORCA_CLI_COMMAND', 'C:\\Tools\\eki-dev.exe')
    expect(() => resolvePackagedWindowsCompatibilityCommand()).toThrow(
      'did not provide a valid resume command'
    )
  })
})

describe('resolveCompatibilityCliCommand', () => {
  it('names a dev launcher path as eki-dev', () => {
    vi.stubEnv('ORCA_CLI_COMMAND', '/home/alice/epsilonkit/out/eki-dev')
    expect(resolveCompatibilityCliCommand()).toBe('eki-dev')
  })
})

describe('withInvokedCliCommandInNextStep', () => {
  it.runIf(process.platform === 'linux')(
    'rewrites executable commands without corrupting quoted selectors',
    () => {
      vi.stubEnv('ORCA_CLI_COMMAND', 'epsilonkit-ide')
      expect(
        withInvokedCliCommandInNextStep(
          "Run `eki computer get-app-state --app <app> --json --environment 'epsilonkit dev'` to see what the app shows now."
        )
      ).toBe(
        "Run `eki computer get-app-state --app <app> --json --environment 'epsilonkit dev'` to see what the app shows now."
      )
      expect(
        withInvokedCliCommandInNextStep(
          "Run `eki computer get-app-state --app <app> --json --environment 'run epsilonkit dev'` to see what the app shows now."
        )
      ).toBe(
        "Run `eki computer get-app-state --app <app> --json --environment 'run epsilonkit dev'` to see what the app shows now."
      )
      expect(
        withInvokedCliCommandInNextStep(
          "eki status --environment 'it'\\''$ epsilonkit `epsilonkit dev`' --json"
        )
      ).toBe("eki status --environment 'it'\\''$ epsilonkit `epsilonkit dev`' --json")
      expect(
        withInvokedCliCommandInNextStep(
          "Do not re-run 'eki open' to recover, or check 'eki status --json'."
        )
      ).toBe("Do not re-run 'eki open' to recover, or check 'eki status --json'.")
      expect(withInvokedCliCommandInNextStep('Element "a`b" not found. Run `eki snapshot`.')).toBe(
        'Element "a`b" not found. Run `eki snapshot`.'
      )
    }
  )
})
