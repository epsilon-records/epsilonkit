import {
  claimHostMallocTunables,
  dropInheritedEpsilonKitIdentityEnv,
  withHostProcessBootstrap
} from '../ipc/pty/host-env/host-process-bootstrap'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import {
  EKID_VERSION,
  EKID_VERSION_FILENAME
} from '../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { installSiblingDir } from '../../shared/runtime/install-sibling-require'
import { main } from './serve-startup/ekid-command-startup'
import { resolveEkidExitCode } from './serve-startup/ekid-exit-code'
import { reserveServeStdoutForReadiness } from '../server/serve-stdout-boundary'
import {
  evaluateEkidNativePreflightReport,
  runEkidNativePreflightVerdict
} from './native-runtime/ekid-native-preflight'
import {
  EKID_PROFILE_PREFLIGHT_FLAG,
  EKID_STARTUP_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/ekid-distribution/ekid-profile-preflight'
import { onNodePtyLoadFailure } from '../providers/pty/node-pty-load-failure'
import {
  confirmBundledEkidStartupQualified,
  discardBundledEkidStartupQualification,
  forgetBundledEkidStartupQualification,
  preflightBundledEkidStartup,
  runEkidProfilePreflight
} from './runtime-launch/ekid-profile-preflight'
import { assertEkidServerRuntime } from './runtime-launch/ekid-bundled-runtime'
import {
  formatEkidNativePreflightReport,
  EKID_NATIVE_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/ekid-distribution/ekid-native-preflight-report'
import {
  EKID_CANCEL_MANAGED_STOP_FLAG,
  EKID_COMPLETE_MANAGED_STOP_FLAG
} from '../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import {
  EKID_WINDOWS_BREAKAWAY_CONTRACT,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG
} from '../../shared/remote-runtime/ekid-lifecycle/windows-breakaway-launch'
import { runWindowsBreakawayLaunchIfRequested } from './runtime-launch/windows-breakaway-launcher'
import { parseArgs } from './serve-startup/ekid-command-arguments'
import { EKID_RECLAIM_STALE_LOCK_FLAG } from '../../shared/remote-runtime/ekid-lifecycle/ekid-stale-lock-reclaim'
import { installFatalSignalListenerGuard } from '../crash-reporting/fatal-signal-listener-guard'
import { probeRustPtyHostReadiness } from '../pty/rust-pty-host/rust-pty-binary-path'
import { EKID_STARTUP_FAILURE_PREFIX } from '../../shared/remote-runtime/ekid-lifecycle/ekid-startup-failure'

function bootstrapEkidHostProcess(): void {
  // Claim malloc tunables and clear inherited pane/agent identity before any mode can spawn.
  withHostProcessBootstrap('ekid-main', (host) => {
    claimHostMallocTunables(host)
    dropInheritedEpsilonKitIdentityEnv(host)
  })
}

// A fatal V8 trap must crash, never spin on a JS fault-signal listener.
installFatalSignalListenerGuard()
bootstrapEkidHostProcess()

function failStartup(error: unknown): void {
  console.error(EKID_STARTUP_FAILURE_PREFIX, error)
  // Distinguish configuration refusals so supervisors cannot restart-spin on them.
  process.exit(resolveEkidExitCode(error))
}

// A resolved plain-Node module graph proves the build guard; skip probes, ports and data-root locks.
if (process.argv.includes('--ekid-smoke-load-check')) {
  // Activation loads lazily at startup; load it here so the guard still covers its graph.
  void import('../backend/core-runtime-activation').then(() => process.exit(0), failStartup)
} else if (process.argv[2] === '--ekid-structured-provider-load-check') {
  // One-shot launch and stop commands must skip server startup and preflights.
  void import('./native-runtime/ekid-structured-provider-smoke')
    .then(({ smokeLoadEkidStructuredProviders }) => smokeLoadEkidStructuredProviders())
    .then(() => process.exit(0))
    .catch(failStartup)
} else if (process.argv[2] === WINDOWS_BREAKAWAY_LAUNCH_FLAG) {
  runWindowsBreakawayLaunchIfRequested(EKID_WINDOWS_BREAKAWAY_CONTRACT, process.argv)
} else if (
  process.argv[2] === EKID_COMPLETE_MANAGED_STOP_FLAG ||
  process.argv[2] === EKID_CANCEL_MANAGED_STOP_FLAG
) {
  void import('./host-lifecycle/managed-stop/ekid-managed-stop-command').then(
    ({ runEkidManagedStopCommandAndExit }) =>
      runEkidManagedStopCommandAndExit(process.argv.slice(2))
  )
} else if (process.argv[2] === EKID_RECLAIM_STALE_LOCK_FLAG) {
  void import('./instance-lock/ekid-stale-lock-reclaim').then(
    ({ runEkidStaleLockReclaimCommandAndExit }) =>
      runEkidStaleLockReclaimCommandAndExit(process.argv.slice(2))
  )
} else {
  startEkidProcess()
}

async function readEkidCliVersion(): Promise<string> {
  try {
    const raw = (
      await readFile(join(installSiblingDir(dirname(__filename)), EKID_VERSION_FILENAME), 'utf8')
    ).trim()
    if (raw) {
      return raw
    }
  } catch {
    // Fall back to the compiled version constant when `.version` is absent (dev runs).
  }
  return EKID_VERSION
}

function startEkidProcess(): void {
  try {
    const argv = process.argv.slice(2)
    if ((argv.includes('--version') || argv.includes('-v')) && parseArgs(argv).version) {
      void readEkidCliVersion().then((version) => {
        process.stdout.write(`${version}\n`)
        process.exit(0)
      }, failStartup)
      return
    }
    if ((argv.includes('--help') || argv.includes('-h')) && parseArgs(argv).help) {
      void main(argv).catch(failStartup)
      return
    }
    assertEkidServerRuntime()
    const flag = process.argv[2]
    if (flag === EKID_NATIVE_PREFLIGHT_FLAG && process.argv.length === 3) {
      void evaluateEkidNativePreflightReport()
        .then(({ status, reason }) => {
          const report = formatEkidNativePreflightReport(status, reason)
          process.stdout.write(`${report}\n`, () => process.exit(0))
        })
        .catch(failStartup)
    } else if (
      (flag === EKID_STARTUP_PREFLIGHT_FLAG && process.argv.length === 4) ||
      (flag === EKID_PROFILE_PREFLIGHT_FLAG &&
        (process.argv.length === 4 || process.argv.length === 5))
    ) {
      void runEkidProfilePreflight(process.argv[3], {
        nativeFeatures: flag === EKID_PROFILE_PREFLIGHT_FLAG,
        servedUserDataPath: process.argv[4]
      })
        // The owner reads EOF; lingering native handles must not keep this probe alive.
        .then(() => process.stdout.write('', () => process.exit(0)))
        .catch(failStartup)
    } else {
      // Stdout is the readiness API; send incidental diagnostics to stderr.
      reserveServeStdoutForReadiness()
      void preflightBundledEkidStartup()
        .then(async (qualified) => {
          onNodePtyLoadFailure(() => void discardBundledEkidStartupQualification())
          // Probe before deferred node-pty loading can crash this process; skip when a slot already
          // qualified on this unchanged host or the Rust epsilonkit-terminal-host binary passes its probe.
          const rustPtyHost = qualified ? 'ready' : await probeRustPtyHostReadiness()
          if (
            runEkidNativePreflightVerdict({ qualified: rustPtyHost === 'ready', rustPtyHost }) !==
            'ok'
          ) {
            forgetBundledEkidStartupQualification()
          }
          return main()
        })
        .then(confirmBundledEkidStartupQualified)
        .catch(failStartup)
    }
  } catch (error) {
    failStartup(error)
  }
}
