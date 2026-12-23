import type { SkillInstallDestination } from '../../../shared/skills/installation/skill-install-contract'
import type { EpsilonKitRuntimeService } from '../../runtime/epsilonkit-runtime'

export async function classifySkillCloudInstallTarget(
  runtime: EpsilonKitRuntimeService,
  input: { environmentId?: string; destination: SkillInstallDestination }
): Promise<'local' | 'remote'> {
  return input.environmentId || (await runtime.skillInstallDestinationUsesSsh(input.destination))
    ? 'remote'
    : 'local'
}
