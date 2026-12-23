// The EpsilonKit web console, where team and admin settings are managed. The desktop only links to it;
// main opens the page in the system browser through a single-use ticket URL from auth.
import type { EpsilonKitProfileAuthStatus } from './epsilonkit-profiles/epsilonkit-profiles'

/** The capability auth sets for accounts that can use the web console. */
export const ORCA_CLOUD_CONSOLE_CAPABILITY = 'billing'

const ORCA_CLOUD_CONSOLE_SECTIONS = ['home'] as const
export type EpsilonKitCloudConsoleSection = (typeof ORCA_CLOUD_CONSOLE_SECTIONS)[number]

export type EpsilonKitCloudConsoleOpenArgs = { section: EpsilonKitCloudConsoleSection }

export type EpsilonKitCloudConsoleOpenResult =
  /** `ticketError`: a signed-in desktop's ticket failed or pointed off the allowed origins. */
  | { status: 'opened'; signedIn: boolean; ticketError?: 'failed' | 'rejected' }
  | { status: 'unconfigured' }
  | { status: 'failed'; error: string }

export function isEpsilonKitCloudConsoleSection(
  value: unknown
): value is EpsilonKitCloudConsoleSection {
  return ORCA_CLOUD_CONSOLE_SECTIONS.some((section) => section === value)
}

/** UI only: the console re-checks access server side. */
export function isEpsilonKitCloudConsoleAvailable(
  auth: EpsilonKitProfileAuthStatus | null
): boolean {
  return (
    auth?.state === 'connected' && auth.capabilities?.flags[ORCA_CLOUD_CONSOLE_CAPABILITY] === true
  )
}
