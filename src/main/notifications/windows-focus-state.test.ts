import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { isOrcaSilencedByFocus } from './notification-focus-state'
import { isAppSilencedByWindowsFocusAssist } from './windows-focus-state'

const { readPriorityOnlyProfile } = vi.hoisted(() => ({
  readPriorityOnlyProfile: vi.fn<() => number[]>()
}))

vi.mock('electron', () => ({ app: { isPackaged: true } }))
// Priority only, as @orca/windows-notifications reports it.
vi.mock('node:module', () => ({ createRequire: () => () => ({ getFocusAssistState: () => 1 }) }))
vi.mock('../windows/windows-native-registry', () => ({
  loadWindowsNativeRegistry: () => ({
    HK: { CU: 0x80000001, LM: 0x80000002 },
    getRegistryKey: () => ({ Data: { name: 'Data', type: 3, value: readPriorityOnlyProfile() } })
  })
}))

// Data values Windows 11 25H2 wrote when com.epsilonrecords.epsilonkit was added to, then removed from, the
// Priority only list through the shell's QuietHours service.
const LISTS_ORCA =
  '43 42 01 00 0A 02 01 00 2A 06 FB 8A 91 D9 06 2A 2B 0E 3E 43 42 01 00 C2 0A 01 CD 14 06 02 05 ' +
  '00 01 01 01 02 01 03 01 04 00 CC 28 12 01 11 63 00 6F 00 6D 00 2E 00 73 00 74 00 61 00 62 00 ' +
  '6C 00 79 00 61 00 69 00 2E 00 6F 00 72 00 63 00 61 00 00 00 00 00'
const LISTS_NO_APPS =
  '43 42 01 00 0A 02 01 00 2A 06 AC 8B 91 D9 06 2A 2B 0E 17 43 42 01 00 C2 0A 01 CD 14 06 02 05 ' +
  '00 01 01 01 02 01 03 01 04 00 00 00 00 00'

const RECORDED_APP_ID = 'com.epsilonrecords.epsilonkit'
const EPSILONKIT_APP_ID = 'com.epsilonrecords.epsilonkit'

const bytes = (hex: string): number[] => hex.split(' ').map((byte) => Number.parseInt(byte, 16))

/** The recording with its one listed app renamed, keeping both length prefixes correct. */
function listing(appId: string): number[] {
  const recorded = Buffer.from(bytes(LISTS_ORCA))
  const entry = (id: string): Buffer =>
    Buffer.concat([Buffer.from([id.length]), Buffer.from(id, 'utf16le')])
  const start = recorded.indexOf(entry(RECORDED_APP_ID))
  const head = Buffer.from(recorded.subarray(0, start))
  // Byte 18 holds the length of the data after it, which ends in three bytes it leaves out.
  head[18] += 2 * (appId.length - RECORDED_APP_ID.length)
  const tail = recorded.subarray(start + entry(RECORDED_APP_ID).length)
  return [...head, ...entry(appId), ...tail]
}

describe('Windows Focus Assist Priority only', () => {
  const platform = process.platform
  beforeAll(() => Object.defineProperty(process, 'platform', { value: 'win32' }))
  afterAll(() => Object.defineProperty(process, 'platform', { value: platform }))

  it('finds an app in the list exactly as Windows recorded it', () => {
    expect(listing(RECORDED_APP_ID)).toEqual(bytes(LISTS_ORCA))
    readPriorityOnlyProfile.mockReturnValue(bytes(LISTS_ORCA))
    expect(isAppSilencedByWindowsFocusAssist(RECORDED_APP_ID)).toBe(false)
  })

  it('lets the sound play when the priority list names EpsilonKit', async () => {
    readPriorityOnlyProfile.mockReturnValue(listing(EPSILONKIT_APP_ID))
    await expect(isOrcaSilencedByFocus()).resolves.toBe(false)
  })

  it('keeps the sound muted when the priority list names only Orca', async () => {
    readPriorityOnlyProfile.mockReturnValue(bytes(LISTS_ORCA))
    await expect(isOrcaSilencedByFocus()).resolves.toBe(true)
  })

  it('keeps the sound muted when the priority list is empty', async () => {
    readPriorityOnlyProfile.mockReturnValue(bytes(LISTS_NO_APPS))
    await expect(isOrcaSilencedByFocus()).resolves.toBe(true)
  })

  it('keeps the sound muted when the priority list cannot be read', async () => {
    readPriorityOnlyProfile.mockImplementation(() => {
      throw new Error('RegOpenKeyExW failed with status 5')
    })
    await expect(isOrcaSilencedByFocus()).resolves.toBe(true)
  })
})
