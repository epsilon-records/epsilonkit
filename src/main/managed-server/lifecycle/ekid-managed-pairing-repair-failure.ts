export const EKID_PAIRING_REPAIR_FAILED_CODE = 'ekid_pairing_repair_failed'

export class EkidManagedPairingRepairFailedError extends Error {
  readonly code = EKID_PAIRING_REPAIR_FAILED_CODE
  constructor(reason: string) {
    super(
      `${EKID_PAIRING_REPAIR_FAILED_CODE}: the EpsilonKit server on this host no longer accepts this ` +
        `computer, and EpsilonKit couldn't pair with it again over SSH: ${reason}. Nothing on the host ` +
        `was stopped; its terminals can't be verified until EpsilonKit pairs again. Connect again to retry.`
    )
    this.name = 'EkidManagedPairingRepairFailedError'
  }
}
