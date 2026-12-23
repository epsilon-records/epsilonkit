import {
  EKID_BUILD_TARGET_FILENAME,
  EKID_LAUNCHER_FILENAME,
  EKID_SERVER_ENTRY_FILENAME,
  EKID_NODE_RUNTIME_DIR_PREFIX,
  EKID_NODE_RUNTIME_MARKER_FILENAME,
  EKID_NODE_RUNTIME_POSIX_EXECUTABLE,
  EKID_RUNTIMES_DIRNAME,
  ekidBunRuntimeFilename
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { assertPosixEkidHost } from './ekid-remote-host-support'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

// Assign the long slot path once to reduce command size on the wire.
function assignEkidSlot(directory: string): string {
  return `ekid_slot=${quotePosixShell(directory.replace(/\/+$/, ''))}; `
}

// Rollback must still accept legacy single-entry slots; standalone binaries need no script entry.
export function selectEkidSlotEntryCommand(host: RemoteHostPlatform, directory: string): string {
  assertPosixEkidHost(host)
  const standalone = `"$ekid_slot"/${quotePosixShell(EKID_STANDALONE_POSIX_EXECUTABLE)}`
  const server = `"$ekid_slot"/${quotePosixShell(EKID_SERVER_ENTRY_FILENAME)}`
  const launcher = `"$ekid_slot"/${quotePosixShell(EKID_LAUNCHER_FILENAME)}`
  return (
    `${assignEkidSlot(directory)}` +
    `if [ -x ${standalone} ]; then ekid_entry=; ` +
    `elif [ -f ${server} ]; then ekid_entry=${server}; else ekid_entry=${launcher}; fi`
  )
}

/** Set $ekid_runtime or exit 78; callers decide what an absent marker means. */
export function ekidNodeSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  dirVar?: string
): string {
  assertPosixEkidHost(host)
  const slotVar = dirVar ?? 'ekid_slot'
  const nodeMarker = `"$${slotVar}"/${quotePosixShell(EKID_NODE_RUNTIME_MARKER_FILENAME)}`
  const nodeRuntimePrefix = `"\${${slotVar}%/*}"/${quotePosixShell(
    `${EKID_RUNTIMES_DIRNAME}/${EKID_NODE_RUNTIME_DIR_PREFIX}`
  )}`
  const nodeExecutable = quotePosixShell(`/${EKID_NODE_RUNTIME_POSIX_EXECUTABLE}`)
  return (
    `${dirVar ? '' : assignEkidSlot(directory)}ekid_node_sha=$(cat ${nodeMarker}) || exit 78; ` +
    // The digest becomes a path segment; reject non-SHA256 values.
    // Leading ( keeps the case pattern parseable inside command substitution.
    'case "$ekid_node_sha" in ("" | *[!0-9a-f]*) exit 78;; esac; ' +
    '[ "${#ekid_node_sha}" -eq 64 ] || exit 78; ' +
    `ekid_runtime=${nodeRuntimePrefix}"$ekid_node_sha"${nodeExecutable}; ` +
    '[ -x "$ekid_runtime" ] || exit 78; '
  )
}

/** Keeps address space small under RLIMIT_AS: undici's WASM memory otherwise reserves 4-9 GiB (#37538).
 * Caps any WASM memory in ekid at 64 MiB. Pinned Node only: older host Node rejects the flag. */
const EKID_PINNED_NODE_FLAGS = '--disable-wasm-trap-handler --wasm-max-mem-pages=1024'

/** Also sets $ekid_runtime_flags. Legacy host Node fallback must never hide an incomplete Node or Bun slot. */
export function selectEkidSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  legacyNodePath: string,
  options: { dirVar?: string } = {}
): string {
  assertPosixEkidHost(host)
  const inDir = (name: string): string =>
    options.dirVar
      ? `"$${options.dirVar}"/${quotePosixShell(name)}`
      : quotePosixShell(joinRemotePath(host, directory, name))
  const standalone = inDir(EKID_STANDALONE_POSIX_EXECUTABLE)
  const nodeMarker = inDir(EKID_NODE_RUNTIME_MARKER_FILENAME)
  const runtime = inDir(ekidBunRuntimeFilename(host.os))
  const target = inDir(EKID_BUILD_TARGET_FILENAME)
  return (
    // One compound command: launch chains it with && after cd.
    `if [ -x ${standalone} ]; then ekid_runtime=${standalone}; ekid_runtime_flags=; ` +
    `elif [ -e ${nodeMarker} ]; then ${ekidNodeSlotRuntimeCommand(host, directory, options.dirVar)}` +
    `ekid_runtime_flags=${quotePosixShell(EKID_PINNED_NODE_FLAGS)}; ` +
    `elif [ -e ${target} ] || [ -e ${runtime} ]; then ` +
    `[ -x ${runtime} ] || exit 78; ekid_runtime=${runtime}; ekid_runtime_flags=; ` +
    `else ekid_runtime=${quotePosixShell(legacyNodePath)}; ekid_runtime_flags=; fi`
  )
}
