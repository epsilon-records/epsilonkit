/** Standalone compiled `ekid` executable names used by zero-Node distribution slots. */
export const EKID_STANDALONE_POSIX_EXECUTABLE = 'ekid'
export const EKID_STANDALONE_WINDOWS_EXECUTABLE = 'ekid.exe'

export function ekidStandaloneExecutable(target: string): string {
  return target === 'win32' || target.startsWith('win32-')
    ? EKID_STANDALONE_WINDOWS_EXECUTABLE
    : EKID_STANDALONE_POSIX_EXECUTABLE
}
