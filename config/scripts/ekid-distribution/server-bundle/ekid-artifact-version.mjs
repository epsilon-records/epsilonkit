import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  EKID_MOBILE_WEB_MANIFEST,
  EKID_VERSION,
  ekidArtifactFilenames
} from '../../../../src/shared/remote-runtime/ekid-distribution/ekid-artifacts.ts'
import { ekidStandaloneArtifactFilenames } from '../../../../src/shared/remote-runtime/ekid-distribution/ekid-standalone-artifacts.ts'
import { readEkidMobileWebAssetFilenames } from './ekid-mobile-web-bundle.mjs'

/** The runtime enters through `.runtime-node`'s executableSha256 string, never its bytes (design D2). */
export function computeEkidFullVersion(
  artifactDir,
  { target, agentBrowserFilename, standalone = false }
) {
  const hash = createHash('sha256')
  const filenames = standalone
    ? ekidStandaloneArtifactFilenames(
        target,
        existsSync(join(artifactDir, EKID_MOBILE_WEB_MANIFEST))
          ? readEkidMobileWebAssetFilenames(artifactDir)
          : null
      )
    : ekidArtifactFilenames(target, readEkidMobileWebAssetFilenames(artifactDir))
  for (const filename of filenames) {
    const artifactPath = join(artifactDir, filename)
    if (!existsSync(artifactPath)) {
      const manifestFile = standalone
        ? 'src/shared/remote-runtime/ekid-distribution/ekid-standalone-artifacts.ts'
        : 'src/shared/remote-runtime/ekid-distribution/ekid-artifacts.ts'
      throw new Error(
        `ekid declares ${filename} in ${standalone ? 'STANDALONE_COMMON_FILES' : 'EKID_ARTIFACTS'} ` +
          `but never emitted it. Add the build step, or drop it from ${manifestFile}.`
      )
    }
    hash.update(readFileSync(artifactPath))
  }
  if (agentBrowserFilename && existsSync(join(artifactDir, agentBrowserFilename))) {
    hash.update(readFileSync(join(artifactDir, agentBrowserFilename)))
  }
  return `${EKID_VERSION}+${hash.digest('hex').slice(0, 12)}`
}
