import { join } from 'node:path'
import { hashEkidLauncher } from '../../../shared/remote-runtime/ekid-distribution/ekid-build-identity'
import { EKID_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'

export function computeLocalEkidBuildHash(localEkidDir: string): string {
  return hashEkidLauncher(join(localEkidDir, EKID_LAUNCHER_FILENAME))
}
