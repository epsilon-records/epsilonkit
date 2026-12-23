export type HostEpsilonKitUpdateOwner = Record<string, never>

export const owners = new Map<string, HostEpsilonKitUpdateOwner>()

export function ownerOf(hostId: string): HostEpsilonKitUpdateOwner {
  let owner = owners.get(hostId)
  if (!owner) {
    owner = {}
    owners.set(hostId, owner)
  }
  return owner
}
