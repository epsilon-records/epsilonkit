import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PAIR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['pair'],
    summary:
      'Pair a phone or another EpsilonKit with the EpsilonKit already running here, without restarting it',
    usage:
      'epsilonkit pair [--mobile [--relay]] [--address <host>] [--grant-desktop-control] [--rotate] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'mobile',
      'relay',
      'address',
      'grant-desktop-control',
      'rotate'
    ],
    notes: [
      'Asks the EpsilonKit running for this profile (desktop app, `eki serve`, or its service) for a pairing offer. Nothing restarts and existing clients stay connected.',
      'Without --mobile it prints an access link for another EpsilonKit (Settings → Remote EpsilonKit Servers → Add Server). --mobile prints a QR code and link for EpsilonKit Mobile.',
      '--address is the host or IP the client should dial, such as a Tailscale address. Without it EpsilonKit picks this machine’s default LAN address.',
      'The first network pairing makes a loopback-only EpsilonKit listen on every interface, as pairing from the desktop app does. An EpsilonKit started on a fixed address (`eki serve --bind`, or an SSH-managed server) keeps it; on loopback, phones pair only through --relay or an --address that forwards to it.',
      'Mobile pairing is LAN-only (same network or tailnet) unless --relay is given; Relay needs this host’s EpsilonKit signed in (`eki auth login`).',
      'An unused offer is reused until --rotate replaces it. After EpsilonKit restarts it can’t be printed again, so a new one is made and the earlier link keeps working until --rotate. Clients that already paired keep their access.',
      'Use `epsilonkit pair devices` to find the device ID and `epsilonkit pair revoke <id>` to remove access.',
      "--grant-desktop-control lets EpsilonKit drive this machine's desktop (eki computer) for the paired EpsilonKit. Off, EpsilonKit won't do it for the client; anything with a terminal here can. It applies only to an access link, not to a phone.",
      'Paired clients and phones can’t create offers through EpsilonKit, but anything with a terminal here can. Revoking a paired client also revokes links made from terminals it opened.'
    ],
    examples: [
      'epsilonkit pair --mobile',
      'epsilonkit pair --mobile --address 100.64.1.20',
      'epsilonkit pair --address 100.64.1.20',
      'epsilonkit pair --mobile --rotate --json'
    ]
  },
  {
    path: ['pair', 'mobile'],
    summary:
      'Open Settings → Mobile in EpsilonKit desktop to show a phone pairing QR code on screen',
    usage: 'epsilonkit pair mobile [target-host] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'target-host'],
    positionalArgs: ['target-host'],
    notes: [
      'Asks the running EpsilonKit desktop app to open Settings → Mobile with the chosen host selected and show the QR code on screen.',
      'Pass a saved remote server name or ID as [target-host], or omit it to pair this computer.',
      'Never prints or returns pairing codes, tokens, or QR payloads.'
    ],
    examples: ['epsilonkit pair mobile', 'epsilonkit pair mobile my-server']
  },
  {
    path: ['pair', 'devices'],
    summary: 'List paired devices and access links on this EpsilonKit server',
    usage: 'epsilonkit pair devices [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Run as the user running EpsilonKit on the server. A paired connection cannot manage access.'
    ]
  },
  {
    path: ['pair', 'revoke'],
    summary: 'Revoke access for a device or access link by ID',
    usage: 'epsilonkit pair revoke <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'device-id'],
    positionalArgs: ['device-id'],
    destructive: true,
    notes: [
      'Run as the user running EpsilonKit on the server. Use an ID from `epsilonkit pair devices`.',
      'Revocation immediately disconnects the device and revokes any links it created.'
    ]
  }
]
