import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { shouldCaptureFullFirstUserPrompt } from '../../prompts/session-scanner-first-user-prompt'
import { throwIfAiVaultScanCancelled } from '../../scan-lifecycle/ai-vault-scan-cancellation'
import { parseEpsilonKitJournalSessionViaWorker } from './session-scanner-epsilonkit-journal-worker'

/** List metadata only; transcript consumers read journals through readEpsilonKitJournalTranscript. */
export async function parseEpsilonKitJournalSession(args: {
  dbPath: string
  epsilonkitSessionId: string
  platform: NodeJS.Platform
  signal?: AbortSignal
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}): Promise<AiVaultSession | null> {
  throwIfAiVaultScanCancelled(args.signal)
  return parseEpsilonKitJournalSessionViaWorker({
    dbPath: args.dbPath,
    epsilonkitSessionId: args.epsilonkitSessionId,
    platform: args.platform,
    fullFirstUserPrompt: shouldCaptureFullFirstUserPrompt(),
    folderWorkspacePathsById: args.folderWorkspacePathsById,
    signal: args.signal
  })
}
