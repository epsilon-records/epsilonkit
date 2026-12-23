import type {
  AiVaultAgent,
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { extractString } from '../../../../shared/text/trimmed-string'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import type { TranscriptMessage } from '../../transcripts/session-transcript-consumers'

export type EpsilonKitJournalDiscoveryRow = {
  sessionId: string
  nativeId: string | null
  agent: AiVaultAgent
  cwd: string | null
  mtimeMs: number
  lastSequence: number
}

export type EpsilonKitJournalDiscoverValue = {
  rows: EpsilonKitJournalDiscoveryRow[]
  issues: AiVaultScanIssue[]
}

export type EpsilonKitJournalCaptureResume = {
  afterSequence: number
  prefixHash: string
}

export type EpsilonKitJournalCaptureValue = {
  session: AiVaultSession | null
  messages: TranscriptMessage[]
  mode: 'append' | 'replace'
  committedSequence: number
  prefixHash?: string
}

export type EpsilonKitJournalDiscoverRequest = {
  id: number
  kind: 'epsilonkitJournalDiscover'
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type EpsilonKitJournalParseRequest = {
  id: number
  kind: 'epsilonkitJournalParse'
  dbPath: string
  epsilonkitSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type EpsilonKitJournalCaptureRequest = {
  id: number
  kind: 'epsilonkitJournalCapture'
  dbPath: string
  epsilonkitSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  resume?: EpsilonKitJournalCaptureResume
}

export type EpsilonKitJournalSqliteRequest =
  | EpsilonKitJournalDiscoverRequest
  | EpsilonKitJournalParseRequest
  | EpsilonKitJournalCaptureRequest

export type EpsilonKitJournalSqliteResponse =
  | {
      id: number
      ok: true
      kind: 'epsilonkitJournalDiscover'
      value: EpsilonKitJournalDiscoverValue
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'epsilonkitJournalParse'
      value: AiVaultSession | null
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'epsilonkitJournalCapture'
      value: EpsilonKitJournalCaptureValue
      maxSnapshotMs?: number
    }
  | { id: number; ok: false; error: string; maxSnapshotMs?: number }

export function isEpsilonKitJournalSqliteRequest(request: {
  kind: string
}): request is EpsilonKitJournalSqliteRequest {
  return (
    request.kind === 'epsilonkitJournalDiscover' ||
    request.kind === 'epsilonkitJournalParse' ||
    request.kind === 'epsilonkitJournalCapture'
  )
}

export function resolveEpsilonKitJournalRecordCwd(
  launchDirectory: string | null,
  workspaceId: string | null,
  workspaceKind: string | null,
  folderWorkspacePathsById?: Readonly<Record<string, string>>
): string | null {
  if (launchDirectory) {
    return launchDirectory
  }
  if (!workspaceId) {
    return null
  }
  if (workspaceKind === 'folder') {
    return extractString(folderWorkspacePathsById?.[workspaceId])
  }
  return splitWorktreeIdForFilesystem(workspaceId)?.worktreePath ?? null
}
