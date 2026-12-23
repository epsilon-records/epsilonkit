import { join } from 'node:path'
import { prepareEkidSecretStore } from '../host-runtime/ekid-host-adapters'

export async function prepareEkidSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { migratePlaintextCredentials, ekidCredentialRoot } =
    await import('./ekid-plaintext-credential-migration')
  // Keep sealing keys outside disposable ORCA_USER_DATA roots.
  if (await prepareEkidSecretStore(ekidCredentialRoot(), userDataPath)) {
    await migratePlaintextCredentials(getSecretStore())
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, 'epsilonkit-data.json') })
}
