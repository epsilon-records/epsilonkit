import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const REQUIRED_CONTEXT = 'PR checks passed'
// GitHub counts a skipped required check as passed, so drafts must never report the exact name.
const GATE_NAME = `github.event.pull_request.draft == true && 'PR checks wait for a ready PR' || '${REQUIRED_CONTEXT}'`
const GATE_CONDITION = 'always() && github.event.pull_request.draft != true'

const unwrapExpression = (value) => value?.replace(/^\$\{\{\s*|\s*\}\}$/g, '').trim()

export function verifyRequiredPrContext(parseYaml) {
  const directory = '.github/workflows'
  const providers = readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .flatMap((file) => {
      const workflow = parseYaml(readFileSync(join(directory, file), 'utf8'))
      return Object.entries(workflow.jobs)
        .filter(([id, job]) => (job.name ?? id).includes(REQUIRED_CONTEXT))
        .map(([id, job]) => ({ owner: `${file}:${id}`, job }))
    })
  const owners = providers.map((provider) => provider.owner)
  if (providers.length !== 1 || owners[0] !== 'pr.yml:verify') {
    throw new Error(`Required PR context must belong only to pr.yml:verify; found ${owners}`)
  }
  const gate = providers[0].job
  if (unwrapExpression(gate.name) !== GATE_NAME) {
    throw new Error('Required PR aggregate must use the required name only on ready PRs.')
  }
  if (unwrapExpression(gate.if) !== GATE_CONDITION) {
    throw new Error(
      'Required PR aggregate must always run, even when cancelled, unless the PR is a draft.'
    )
  }
  if (gate['continue-on-error'] || gate.steps?.some((step) => step['continue-on-error'])) {
    throw new Error('Required PR aggregate must not ignore failures.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const yaml = globalThis.Bun?.YAML
  if (!yaml) {
    throw new Error('Run workflow context validation with the pinned Bun runtime.')
  }
  verifyRequiredPrContext(yaml.parse)
  console.log('Required PR check context verified.')
}
