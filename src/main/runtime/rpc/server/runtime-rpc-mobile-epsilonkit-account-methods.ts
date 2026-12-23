/** The host's own EpsilonKit account sign-in, which a phone runs on the host it names; spread into the
 *  execution-host routes. Signing in/out needs the same power as running commands on the host. */
export const MOBILE_ORCA_ACCOUNT_RPC_METHODS = [
  'epsilonkitAccount.selectOrg',
  'epsilonkitAccount.signIn.cancel',
  'epsilonkitAccount.signIn.complete',
  'epsilonkitAccount.signIn.start',
  'epsilonkitAccount.signIn.wait',
  'epsilonkitAccount.signOut',
  'epsilonkitAccount.status',
  'epsilonkitAccount.subscribe',
  'epsilonkitAccount.unsubscribe'
] as const
