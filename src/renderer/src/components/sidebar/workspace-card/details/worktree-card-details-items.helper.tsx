import { getReadonlyWorkspaceAttachments } from '../../../../../../shared/workspace-attachments/workspace-attachments'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'

export function canUnlink(card: WorktreeCardController): boolean {
  if (card.affiliateListMode) {
    return false
  }
  if (card.canUnlinkReview) {
    return true
  }
  const attachments = getReadonlyWorkspaceAttachments(card.worktree)
  for (let i = 0; i < attachments.length; i += 1) {
    if (attachments[i].type !== 'issue') {
      return true
    }
  }
  return false
}
