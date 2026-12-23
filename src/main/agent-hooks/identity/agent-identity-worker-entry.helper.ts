export type ReverseLookupColumn = 'epsilonkit_session_id' | 'provider_session_id'

export const PROVIDER_SESSION_ID_MATCH_LIMIT = 8

export function querySql(column: ReverseLookupColumn, index: string): string {
  const from = `FROM provider_links INDEXED BY ${quoteIdentifier(index)}`
  return column === 'epsilonkit_session_id'
    ? `SELECT execution_host, wsl_distro, agent, provider_session_id, locator ${from}
       WHERE epsilonkit_session_id = ? LIMIT 1`
    : `SELECT DISTINCT epsilonkit_session_id ${from}
       WHERE provider_session_id = ? LIMIT ${PROVIDER_SESSION_ID_MATCH_LIMIT}`
}

export const quoteIdentifier = (name: string): string => `"${name.replaceAll('"', '""')}"`
