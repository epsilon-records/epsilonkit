import {
  EKID_NODE_RUNTIME_DIR_PREFIX,
  EKID_NODE_RUNTIME_POSIX_EXECUTABLE,
  EKID_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import { EKID_MACHINE_HOMES_DIRNAME } from '../host-state/ekid-machine-home'

/** POSIX shell glob words for ekid's pinned Node runtimes; machine homes may hold other architectures, so callers must self-test each match. */
export function ekidPosixNodeRuntimeGlobs(): [string, string] {
  const store = `${RELAY_REMOTE_DIR}/${EKID_RUNTIMES_DIRNAME}/${EKID_NODE_RUNTIME_DIR_PREFIX}`
  const executable = `/${EKID_NODE_RUNTIME_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${EKID_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(store)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(store)}*${quotePosixShell(executable)}`
  ]
}

/** POSIX shell glob words for installed standalone Bun `ekid` slots (used by stdio bridge when no Node store is present). */
export function ekidPosixStandaloneBinaryGlobs(): [string, string] {
  const base = `${RELAY_REMOTE_DIR}/`
  const executable = `/${EKID_STANDALONE_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${EKID_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(base)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(base)}*${quotePosixShell(executable)}`
  ]
}
