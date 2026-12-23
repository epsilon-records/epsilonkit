let listener: (environmentId: string) => void | Promise<void> = () => {}

export function setManagedEkidPairingRepairedListener(
  next: (environmentId: string) => void | Promise<void>
): void {
  listener = next
}

export function notifyManagedEkidPairingRepaired(environmentId: string): void | Promise<void> {
  return listener(environmentId)
}
