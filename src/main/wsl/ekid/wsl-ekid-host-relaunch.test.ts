import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import type { EkidSlotOptions } from '../../managed-server/activation/ekid-recovery-slot'
import type { EkidRemoteContext } from '../../managed-server/install/ekid-remote-context'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'
import type { WslEkidIncumbent } from './wsl-ekid-incumbent'
import { EkidLaunchBlockedError } from '../../managed-server/activation/ekid-launch-blocked'
import { retryableConnectFailure } from '../host-lifecycle/wsl-host-connect-failure'

const { stopIncumbent, wakeStoppedManagedEkid } = vi.hoisted(() => ({
  stopIncumbent: vi.fn(),
  wakeStoppedManagedEkid: vi.fn()
}))
// The real fenced stop runs; only the lock, record and remote stop are faked.
vi.mock('../../managed-server/activation/ekid-activation-lock', () => ({
  withEkidActivationLock: async (_slot: unknown, run: (lock: unknown) => unknown) =>
    await run({ retain: () => {} })
}))
vi.mock('../../managed-server/activation/ekid-activation-record-store', () => ({
  readEkidActivationRecord: async () => ({ active: '1.4.269' })
}))
vi.mock(import('../../managed-server/lifecycle/ekid-managed-remote-stop'), async (original) => ({
  ...(await original()),
  readRemoteEkidManagedStopTarget: async () => ({
    state: 'ready',
    fencedManagedStop: true,
    context: {
      version: '1.4.269',
      runtimeId: 'test-runtime',
      instance: {
        pid: 1,
        startedAtMs: 2000,
        nonce: 'test-start',
        lockPath: '/home/qa/.orca/ekid.lock'
      }
    }
  })
}))
vi.mock('../../managed-server/lifecycle/ekid-rollback-terminal-barrier', () => ({
  stopIncumbentBehindTerminalBarrier: stopIncumbent
}))
vi.mock('../../managed-server/lifecycle/ekid-managed-wake', () => ({ wakeStoppedManagedEkid }))

const { relaunchAsWslHost } = await import('./wsl-ekid-host-relaunch')

const IDLE: EkidTerminalCensus = {
  liveSessions: 0,
  startedSinceActivation: 0,
  daemonProtocolVersion: null,
  inProcessSessions: 0,
  chatSessions: 0,
  answered: true
}

let environment = 0

function relaunch(census: EkidTerminalCensus, recounted: EkidTerminalCensus = census) {
  const incumbent: WslEkidIncumbent = {
    census,
    readiness: null,
    recount: async () => ({ ...recounted, admissionClosedUntil: 60_000 }),
    releaseAdmission: async () => {}
  }
  // Restarts are remembered per environment for the session; keep cases independent.
  environment += 1
  return relaunchAsWslHost({
    environmentId: `wsl-${environment}`,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stubbed incumbent read and stop never touch the context.
    context: {} as EkidRemoteContext<WslEkidHostTarget>,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked lock, record, stop and wake never read the slot.
    slot: {} as EkidSlotOptions,
    fullVersion: '1.4.269',
    paired: null,
    moveRunning: false,
    readIncumbent: async () => incumbent,
    reprobe: async () => ({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the relaunch only passes readiness through.
      readiness: {} as ServeReadiness,
      launch: 'wsl-host' as const
    })
  })
}

describe('relaunchAsWslHost', () => {
  beforeEach(() => {
    stopIncumbent.mockReset()
    wakeStoppedManagedEkid.mockReset()
    stopIncumbent.mockResolvedValue({ state: 'retired' })
    wakeStoppedManagedEkid.mockResolvedValue({ outcome: 'started' })
  })

  it('restarts a server with no terminals and no chats', async () => {
    const result = await relaunch(IDLE)
    expect(result).toMatchObject({ ready: true, deferredUpdate: null })
    expect(stopIncumbent).toHaveBeenCalledTimes(1)
    expect(wakeStoppedManagedEkid).toHaveBeenCalledTimes(1)
  })

  it('keeps a server running a native chat with no terminals', async () => {
    const result = await relaunch({ ...IDLE, chatSessions: 1 })
    expect(result).toMatchObject({
      ready: true,
      deferredUpdate: { reason: expect.stringContaining('1 chat runs on it') }
    })
    expect(stopIncumbent).not.toHaveBeenCalled()
  })

  it('treats a server that cannot report its chats as running one', async () => {
    const { chatSessions: _, ...older } = IDLE
    for (const census of [older, { ...IDLE, chatSessions: null }]) {
      const result = await relaunch(census)
      expect(result).toMatchObject({
        ready: true,
        deferredUpdate: { reason: expect.stringContaining('could not tell whether a chat runs') }
      })
    }
    expect(stopIncumbent).not.toHaveBeenCalled()
  })

  it('keeps the server when a chat starts before the fenced recount', async () => {
    const result = await relaunch(IDLE, { ...IDLE, chatSessions: 2 })
    expect(result).toMatchObject({
      ready: true,
      deferredUpdate: { reason: expect.stringContaining('2 chats run on it') }
    })
    expect(stopIncumbent).not.toHaveBeenCalled()
    expect(wakeStoppedManagedEkid).not.toHaveBeenCalled()
  })

  // The restart's wake met an interrupted activation whose relaunch the slot guard refused for
  // good: the typed refusal reaches the reconnect ladder, which stops on it.
  it('rethrows a lasting slot-guard refusal from the restart typed', async () => {
    const lasting = new EkidLaunchBlockedError('S2', false, { context: 'recovery' })
    wakeStoppedManagedEkid.mockResolvedValue({
      outcome: 'recovery-refused',
      reason: lasting.message,
      launchBlocked: lasting
    })
    const error = await relaunch(IDLE).catch((caught: unknown) => caught)
    expect(error).toBe(lasting)
    expect(retryableConnectFailure('Ubuntu', error)).toBe(lasting)
  })
})
