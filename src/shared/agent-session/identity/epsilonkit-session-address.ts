import { isAgentSessionId } from './agent-session-id'
import { isTerminalHandle } from '../../terminal/terminal-handle-prefix'
import { ORCA_SESSION_ADDRESS_PREFIX } from './epsilonkit-session-address-prefix'

/** EpsilonKit-minted structured session identity (record id/ORCA_AGENT_SESSION_ID), never provider identity. Orchestration stores bare lineage-root ids after /clear,
 * not live replacement ids; derive mail spelling epsilonkit_session_id:<id> alongside run:/dispatch: addresses.
 * Resolve execution location from records. PTYs have no id today; never use pane keys because later agents inherit panes. */

declare const epsilonkitSessionIdBrand: unique symbol
declare const epsilonkitSessionAddressBrand: unique symbol

/** A bare EpsilonKit session id; only `isEpsilonKitSessionId` and `parseEpsilonKitSessionAddress` produce one. */
export type EpsilonKitSessionId = string & { readonly [epsilonkitSessionIdBrand]: true }
/** An `epsilonkit_session_id:<id>` mail address; only `formatEpsilonKitSessionAddress` produces one. */
export type EpsilonKitSessionAddress = string & { readonly [epsilonkitSessionAddressBrand]: true }

export function isEpsilonKitSessionId(id: string): id is EpsilonKitSessionId {
  return isAgentSessionId(id) && !isTerminalHandle(id)
}

/** A plain random UUID; the agent is on the record, never in the ID. */
export function createEpsilonKitSessionId(randomUuid: () => string): EpsilonKitSessionId {
  const id = randomUuid()
  // Always true for a UUID; the check brands the id without a type assertion.
  if (!isEpsilonKitSessionId(id)) {
    throw new Error(`Not an EpsilonKit session id: ${id}`)
  }
  return id
}

export function formatEpsilonKitSessionAddress(
  epsilonkitSessionId: EpsilonKitSessionId
): EpsilonKitSessionAddress {
  const address = `${ORCA_SESSION_ADDRESS_PREFIX}${epsilonkitSessionId}`
  // Always true for a checked id; the check brands the address without a type assertion.
  if (!isEpsilonKitSessionAddress(address)) {
    throw new Error(`Not an EpsilonKit session id: ${epsilonkitSessionId}`)
  }
  return address
}

/** The bare EpsilonKit session id of an `epsilonkit_session_id:<id>` address; anything else reads as null. */
export function parseEpsilonKitSessionAddress(
  address: string | null | undefined
): EpsilonKitSessionId | null {
  if (!address?.startsWith(ORCA_SESSION_ADDRESS_PREFIX)) {
    return null
  }
  const id = address.slice(ORCA_SESSION_ADDRESS_PREFIX.length)
  return isEpsilonKitSessionId(id) ? id : null
}

function isEpsilonKitSessionAddress(address: string): address is EpsilonKitSessionAddress {
  return parseEpsilonKitSessionAddress(address) !== null
}
