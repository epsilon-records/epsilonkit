// The EpsilonKit profile this ekid opened at startup, which it serves for the process's life.

let served: string | null = null

export function recordEkidServedProfile(profileId: string): void {
  served = profileId
}

/** Null before a profile opens: nothing is served yet. */
export function ekidServedProfileId(): string | null {
  return served
}
