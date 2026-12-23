import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { isValidAppVersion } from '../../../../shared/app-lifecycle/identity/app-version'
import { EKID_TEMPLATE_MANIFEST_FILENAME } from '../../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import {
  EKID_ACTIVATION_FILENAME,
  EKID_ACTIVATION_TRANSACTION_DIRNAME
} from '../../../../main/managed-server/ekid-serve-update-runtime'
import { SERVE_RUNTIME_ENV } from '../../../../shared/remote-runtime/serve-supervisor/ekid-local-serve-selection'
import {
  EKID_REMOTE_DIRNAME,
  parseEkidServerTarballManifest,
  type EkidServerTarballManifest
} from '../../../../shared/remote-runtime/serve-supervisor/ekid-supervised-update-handoff'
import { resolveForegroundEpsilonKitExecutable } from '../../epsilonkit-app-executable'
import { resolveLocalServeRuntime } from '../startup/serve-ekid-launch'
import { errorMessage } from '../../../../shared/errors/error-message'
import { PACKAGED_APP_ROOT_NAME } from '../supervision/serve-supervisor-relocation'
import type { SupervisedEkidBootBlocked } from './serve-ekid-slot-selection'

/** The build a supervised server falls back to: a server tarball, or the Linux desktop package that started it. */
export type SupervisedEkidBase = {
  kind: 'tarball' | 'package'
  appVersion: string
  runtime: EkidServerTarballManifest['runtime']
  /** The base's own ekid; a package unpacks it first, so this runs only when the base must be named or proven. */
  build: () => Promise<{ ekidVersion: string; dir: string }>
}

export async function readSupervisedEkidBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedEkidBase | null> {
  try {
    await stat(join(appRoot, 'bin', 'epsilonkit-ide'))
    const manifest = parseEkidServerTarballManifest(
      await readFile(join(appRoot, 'VERSION'), 'utf8')
    )
    if (manifest) {
      const build = { ekidVersion: manifest.ekidVersion, dir: join(appRoot, 'ekid') }
      const { appVersion, runtime } = manifest
      return { kind: 'tarball', appVersion, runtime, build: async () => build }
    }
  } catch {
    // Not a server tarball; it may be the desktop package.
  }
  return basename(appRoot) === PACKAGED_APP_ROOT_NAME
    ? readPackageBase(appRoot, userDataPath)
    : null
}

/** Boot selection's read: a package it cannot read blocks and retries, never boots over the record. */
export function readBootBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedEkidBase | SupervisedEkidBootBlocked | null> {
  return readSupervisedEkidBase(appRoot, userDataPath).catch((error: unknown) => ({
    kind: 'blocked',
    code: 'ekid_boot_base_unreadable',
    slot: null,
    retry: true,
    diagnostic: `The installed EpsilonKit package could not be read, so nothing was started: ${errorMessage(error)}`
  }))
}

/** Throws while the package cannot be read (an install in progress), so a committed slot is never skipped for it. */
async function readPackageBase(
  appRoot: string,
  userDataPath: string
): Promise<SupervisedEkidBase | null> {
  const pkg: unknown = JSON.parse(await readFile(join(appRoot, 'out', 'package.json'), 'utf8'))
  const appVersion = pkg && typeof pkg === 'object' && 'version' in pkg ? pkg.version : null
  if (typeof appVersion !== 'string' || !isValidAppVersion(appVersion)) {
    throw new Error(
      `the installed EpsilonKit package names no valid version (${String(appVersion)}).`
    )
  }
  const manifest = await readFile(
    join(dirname(appRoot), 'ekid-template', EKID_TEMPLATE_MANIFEST_FILENAME),
    'utf8'
  ).catch(async (error: unknown) => {
    // Local builds may ship no server, so Electron serves them, unless this profile already took an update.
    if (isMissing(error) && !(await hasActivationState(userDataPath))) {
      return null
    }
    throw error
  })
  if (manifest === null) {
    return null
  }
  const template: unknown = JSON.parse(manifest)
  const named = template && typeof template === 'object' && 'runtime' in template
  return {
    kind: 'package',
    appVersion,
    runtime: named && template.runtime === 'standalone-bun' ? 'standalone-bun' : 'node',
    build: async () => {
      // The package's own server, whatever this profile would choose, so recovery never depends on live state.
      const selection = await resolveLocalServeRuntime({
        executable: resolveForegroundEpsilonKitExecutable(),
        appRoot,
        userDataPath,
        usesMacUpdateHandoff: false,
        env: { ...process.env, [SERVE_RUNTIME_ENV]: 'ekid' }
      })
      if (selection.kind !== 'ekid') {
        throw new Error(`the package's server could not be prepared: ${selection.reason}`)
      }
      return { ekidVersion: selection.version, dir: dirname(selection.entry || selection.runtime) }
    }
  }
}

const isMissing = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'

/** Unsure is never absent: only a confirmed-missing marker lets the package fall back to Electron. */
async function hasActivationState(userDataPath: string): Promise<boolean> {
  const remote = join(userDataPath, EKID_REMOTE_DIRNAME)
  const markers = [EKID_ACTIVATION_FILENAME, EKID_ACTIVATION_TRANSACTION_DIRNAME]
  const found = await Promise.all(
    markers.map((name) =>
      stat(join(remote, name)).then(
        () => true,
        (error: unknown) => {
          if (isMissing(error)) {
            return false
          }
          throw error
        }
      )
    )
  )
  return found.some(Boolean)
}
