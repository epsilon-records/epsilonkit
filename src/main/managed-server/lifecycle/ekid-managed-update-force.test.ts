import { describe, expect, it } from 'vitest'
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { emptyEkidActivationRecord } from '../activation/ekid-activation-record'
import { CURRENT_EKID_DAEMON_PROTOCOL } from '../activation/ekid-daemon-protocol-crossing'
import { planEkidUpdate } from '../activation/ekid-update-plan'
import { managedEkidUpdateForce } from './ekid-managed-update-decision'

// What a released ekid answers when its daemon never started: no session or in-process count.
const OLDER_SERVER_UNCOUNTED: EkidTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null,
  answered: true
}

function planWith(force: ReturnType<typeof managedEkidUpdateForce>) {
  return planEkidUpdate({
    record: { ...emptyEkidActivationRecord(), active: 'v1' },
    candidateVersion: 'v2',
    census: OLDER_SERVER_UNCOUNTED,
    candidateDaemonProtocol: CURRENT_EKID_DAEMON_PROTOCOL,
    // The candidate proved no daemon alive: the only terminals left run inside ekid.
    hostDaemonProtocols: [],
    force
  })
}

describe('managedEkidUpdateForce', () => {
  it('keeps a bare force (CLI --force) deferring over an uncounted census', () => {
    const force = managedEkidUpdateForce({ force: true })
    expect(force).toBe('live-terminals')
    expect(planWith(force)).toMatchObject({ action: 'defer', forceable: true })
  })

  it('lets a confirmed force (CLI --force --yes) pass once no daemon is alive', () => {
    const force = managedEkidUpdateForce({ force: true, endInProcessTerminals: true })
    expect(force).toBe(true)
    expect(planWith(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('ignores the confirmation without force', () => {
    expect(managedEkidUpdateForce({ force: false, endInProcessTerminals: true })).toBe(false)
    expect(managedEkidUpdateForce({ endInProcessTerminals: true })).toBeUndefined()
  })

  it('keeps the desktop Update anyway levels', () => {
    expect(
      managedEkidUpdateForce({
        force: true,
        pastLiveTerminals: { incumbentVersion: 'v1', uncounted: true }
      })
    ).toBe(true)
    expect(managedEkidUpdateForce({ pastLiveTerminals: { incumbentVersion: 'v1' } })).toBe(
      'live-terminals'
    )
  })
})
