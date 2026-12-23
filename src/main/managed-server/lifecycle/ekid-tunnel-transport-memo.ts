export type EkidTunnelTransport = 'tcp_forward' | 'stdio_bridge'

const transports = new Map<string, EkidTunnelTransport>()

export function rememberEkidTunnelTransport(
  targetId: string,
  transport: EkidTunnelTransport
): void {
  transports.set(targetId, transport)
}

export function knownEkidTunnelTransport(targetId: string): EkidTunnelTransport | null {
  return transports.get(targetId) ?? null
}
