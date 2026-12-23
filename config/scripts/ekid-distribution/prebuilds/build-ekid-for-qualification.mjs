import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { buildEkidNode } from './build-ekid-node.mjs'
import { currentTarget } from './server-build-target.mjs'
import { buildEkidNodeJavaScript } from '../server-bundle/ekid-node-javascript.mjs'

const sharedJavaScript = join(process.env.RUNNER_TEMP, 'ekid-qualification-javascript')
if (process.argv[2] === 'javascript') {
  // Refuse to mix bundles from different checkouts.
  mkdirSync(sharedJavaScript)
  await buildEkidNodeJavaScript(sharedJavaScript)
} else if (process.argv[2] === 'assemble') {
  await buildEkidNode({
    target: currentTarget(),
    outputDir: join(process.cwd(), 'out', 'ekid'),
    sharedJavaScript
  })
} else {
  throw new Error('Expected javascript or assemble')
}
