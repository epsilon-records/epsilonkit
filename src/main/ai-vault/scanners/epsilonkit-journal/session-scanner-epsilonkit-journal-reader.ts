import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { splitEpsilonKitJournalSessionPath } from '../../../../shared/ai-vault/session-display/epsilonkit-journal-session-path'
import {
  throwIfAiVaultScanCancelled,
  waitForAiVaultScan
} from '../../scan-lifecycle/ai-vault-scan-cancellation'
import type { SessionFileCandidate } from '../../session-scanner-types'
import { TranscriptMessageChannel } from '../../transcripts/session-transcript-channel'
import { transcriptResumableCursor } from '../../transcripts/session-transcript-consumers'
import type { TranscriptReadStats } from '../../transcripts/session-transcript-reader'
import { parseEpsilonKitJournalSession } from './session-scanner-epsilonkit-journal-parser'
import { captureEpsilonKitJournalSessionViaWorker } from './session-scanner-epsilonkit-journal-worker'

/** Stream only new journal messages when the consumer's stored prefix hash still matches. */
export async function readEpsilonKitJournalTranscript(args: {
  candidate: SessionFileCandidate
  platform: NodeJS.Platform
  allowResume: boolean
  stats?: TranscriptReadStats
  signal?: AbortSignal
  indexing?: boolean
  sessionForConsumers?: (session: AiVaultSession | null) => Promise<AiVaultSession | null>
}): Promise<AiVaultSession | null> {
  const epsilonkitJournal = splitEpsilonKitJournalSessionPath(args.candidate.file.path)
  if (!epsilonkitJournal) {
    return null
  }
  throwIfAiVaultScanCancelled(args.signal)
  const source = {
    ...epsilonkitJournal,
    platform: args.platform,
    folderWorkspacePathsById: args.candidate.folderWorkspacePathsById,
    signal: args.signal
  }
  const resume = args.allowResume ? transcriptResumableCursor(args.candidate) : null
  const channel = new TranscriptMessageChannel()
  const readStart = { candidate: args.candidate, indexing: args.indexing, signal: args.signal }

  try {
    // Ask consumers first: a declined or already covered journal must not pay for a prefix check and capture.
    channel.beginRead({
      ...readStart,
      mode: resume ? 'append' : 'replace',
      previousByteOffset: resume?.byteOffset ?? 0
    })
    if (!channel.active) {
      if (args.stats) {
        args.stats.fullParses++
      }
      const session = await parseEpsilonKitJournalSession(source)
      if (args.sessionForConsumers) {
        await waitForAiVaultScan(args.sessionForConsumers(session), args.signal)
        throwIfAiVaultScanCancelled(args.signal)
      }
      return session
    }
    const captured = await captureEpsilonKitJournalSessionViaWorker({
      ...source,
      ...(resume
        ? { resume: { afterSequence: resume.byteOffset, prefixHash: resume.prefixHash } }
        : {})
    })
    const appended = captured.mode === 'append'
    if (resume && !appended) {
      // The worker found the stored prefix changed and captured every visible message instead.
      channel.finishRead({ session: null, byteOffset: 0, incomplete: true, cancelled: true })
      channel.beginRead({ ...readStart, mode: 'replace', previousByteOffset: 0 })
    }
    if (args.stats) {
      if (appended) {
        args.stats.incremental++
      } else {
        args.stats.fullParses++
      }
    }
    for (const message of captured.messages) {
      throwIfAiVaultScanCancelled(args.signal)
      channel.push(message)
      await waitForAiVaultScan(channel.drain(), args.signal)
    }
    const consumerSession = args.sessionForConsumers
      ? await waitForAiVaultScan(args.sessionForConsumers(captured.session), args.signal)
      : captured.session
    throwIfAiVaultScanCancelled(args.signal)
    channel.finishRead({
      session: consumerSession,
      byteOffset: captured.committedSequence,
      incomplete: false,
      prefixHash: captured.prefixHash
    })
    return captured.session
  } catch (error) {
    const cancelled =
      args.signal?.aborted === true || (error instanceof Error && error.name === 'AbortError')
    channel.finishRead({ session: null, byteOffset: 0, incomplete: true, cancelled })
    throwIfAiVaultScanCancelled(args.signal)
    throw error
  }
}
