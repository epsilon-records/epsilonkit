import { isEpsilonKitSessionId, type EpsilonKitSessionId } from './epsilonkit-session-address'

/** A literal EpsilonKit session id for a test, checked by the same predicate production uses. */
export function testEpsilonKitSessionId(id: string): EpsilonKitSessionId {
  if (!isEpsilonKitSessionId(id)) {
    throw new Error(`Not an EpsilonKit session id: ${id}`)
  }
  return id
}
