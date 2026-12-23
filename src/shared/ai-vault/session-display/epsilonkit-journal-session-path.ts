const ORCA_JOURNAL_SESSION_MARKER = '#epsilonkit-journal:'

export function buildEpsilonKitJournalSessionPath(
  dbPath: string,
  epsilonkitSessionId: string
): string {
  return `${dbPath}${ORCA_JOURNAL_SESSION_MARKER}${epsilonkitSessionId}`
}

export function splitEpsilonKitJournalSessionPath(
  filePath: string
): { dbPath: string; epsilonkitSessionId: string } | null {
  const index = filePath.lastIndexOf(ORCA_JOURNAL_SESSION_MARKER)
  if (index <= 0) {
    return null
  }
  const dbPath = filePath.slice(0, index)
  const epsilonkitSessionId = filePath.slice(index + ORCA_JOURNAL_SESSION_MARKER.length)
  if (
    !epsilonkitSessionId ||
    epsilonkitSessionId.includes('/') ||
    epsilonkitSessionId.includes('\\') ||
    epsilonkitSessionId.includes('#')
  ) {
    return null
  }
  return { dbPath, epsilonkitSessionId }
}

export function isEpsilonKitJournalSessionPath(filePath: string): boolean {
  return splitEpsilonKitJournalSessionPath(filePath) !== null
}
