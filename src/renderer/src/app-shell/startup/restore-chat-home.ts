import type { AppState } from '@/store/types'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'

type StartupState = Pick<
  AppState,
  | 'settings'
  | 'activeView'
  | 'activeWorktreeId'
  | 'activeWorkspaceExecutionHostId'
  | 'groupsByWorktree'
  | 'activeGroupIdByWorktree'
  | 'unifiedTabsByWorktree'
  | 'activateTab'
  | 'setSidebarBody'
>

/** Select an existing conversation only within the restored host and focused split.
 * Tab history is oldest first. Never start a session to replace a missing tab. */
export function restoreChatHome(state: StartupState): void {
  if (
    state.settings?.agentDefaultSurface !== 'chat' ||
    !state.settings.experimentalThreadsView ||
    state.activeView !== 'terminal'
  ) {
    return
  }
  if (selectActivityInboxEnabled(state)) {
    state.setSidebarBody('agents')
  }
  const worktreeId = state.activeWorktreeId
  if (!worktreeId) {
    return
  }
  const group = state.groupsByWorktree[worktreeId]?.find(
    (entry) => entry.id === state.activeGroupIdByWorktree[worktreeId]
  )
  if (!group || !group.recentTabIds?.length) {
    return
  }
  const tabs = state.unifiedTabsByWorktree[worktreeId] ?? []
  const active = tabs.find((tab) => tab.id === group.activeTabId)
  if (active?.contentType !== 'terminal') {
    return
  }
  const hostId = state.activeWorkspaceExecutionHostId ?? active.executionHostId ?? 'local'
  const chats = new Set(
    tabs
      .filter(
        (tab) =>
          tab.contentType === 'agent-session' &&
          tab.worktreeId === worktreeId &&
          tab.groupId === group.id &&
          (tab.executionHostId ?? 'local') === hostId
      )
      .map((tab) => tab.id)
  )
  const last = group.recentTabIds.findLast((id) => chats.has(id) && group.tabOrder.includes(id))
  if (last) {
    state.activateTab(last, { worktreeId, recordFocus: false, preservePreview: true })
  }
}
