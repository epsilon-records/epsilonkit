/** Shift traditionally forces system browser; the inversion setting instead chooses the other destination when system is already default. */
export function resolveModifierRouting(
  modifierHeld: boolean,
  openLinksInApp: boolean,
  modifierInverts: boolean
): { wantsEpsilonKit: boolean; wantsSystemBrowser: boolean } {
  if (!modifierHeld) {
    return { wantsEpsilonKit: false, wantsSystemBrowser: false }
  }
  if (!modifierInverts) {
    return { wantsEpsilonKit: false, wantsSystemBrowser: true }
  }
  return { wantsEpsilonKit: !openLinksInApp, wantsSystemBrowser: openLinksInApp }
}
