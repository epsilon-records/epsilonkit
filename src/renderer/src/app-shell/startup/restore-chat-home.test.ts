import { getDefaultSettings } from '../../../../shared/epsilonkit-profiles/constants'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import { expect, it, vi } from 'vitest'
import { restoreChatHome } from './restore-chat-home'

function startup() {
  const activateTab = vi.fn()
  const setSidebarBody = vi.fn()
  const state: Parameters<typeof restoreChatHome>[0] = {
    settings: {
      ...getDefaultSettings('/home/dev'),
      agentDefaultSurface: 'chat',
      experimentalActivityCenter: true,
      experimentalAppRail: true,
      experimentalThreadsView: true
    },
    activeView: 'terminal',
    activeWorktreeId: 'repo',
    activeWorkspaceExecutionHostId: 'local',
    activeGroupIdByWorktree: { repo: 'left' },
    groupsByWorktree: {
      repo: [
        {
          id: 'left',
          worktreeId: 'repo',
          activeTabId: 'shell',
          recentTabIds: ['first', 'last', 'removed', 'other', 'remote', 'shell'],
          tabOrder: ['shell', 'last', 'first', 'other', 'remote']
        }
      ]
    },
    unifiedTabsByWorktree: {
      repo: ['shell', 'last', 'first', 'other', 'remote'].map((id): Tab => ({
        id,
        entityId: id,
        label: id,
        customLabel: null,
        color: null,
        sortOrder: 0,
        createdAt: 1,
        contentType: id === 'shell' ? 'terminal' : 'agent-session',
        worktreeId: 'repo',
        groupId: id === 'other' ? 'right' : 'left',
        executionHostId: id === 'remote' ? 'ssh:remote' : 'local'
      }))
    },
    activateTab,
    setSidebarBody
  }
  return {
    state,
    activateTab,
    setSidebarBody,
    restore: () => restoreChatHome(state)
  }
}
it('restores Inbox and the most recent surviving conversation in the focused split and host', () => {
  const { restore, activateTab, setSidebarBody } = startup()
  restore()
  expect(setSidebarBody).toHaveBeenCalledWith('agents')
  expect(activateTab).toHaveBeenCalledExactlyOnceWith('last', {
    worktreeId: 'repo',
    recordFocus: false,
    preservePreview: true
  })
})
it.each(['last', 'first'])('keeps already selected chat %s', (id) => {
  const { state, restore, activateTab } = startup()
  state.groupsByWorktree.repo[0].activeTabId = id
  restore()
  expect(activateTab).not.toHaveBeenCalled()
})
it('keeps the terminal if no recent conversation survived', () => {
  const { state, restore, activateTab } = startup()
  state.groupsByWorktree.repo[0].recentTabIds = ['removed', 'other', 'remote', 'shell']
  restore()
  expect(activateTab).not.toHaveBeenCalled()
})
it('preserves explicit terminal mode', () => {
  const { state, restore, activateTab, setSidebarBody } = startup()
  state.settings = getDefaultSettings('/home/dev')
  state.settings.agentDefaultSurface = 'terminal'
  state.settings.experimentalThreadsView = true
  restore()
  expect(activateTab).not.toHaveBeenCalled()
  expect(setSidebarBody).not.toHaveBeenCalled()
})

it('uses the restored local terminal host before the workspace host is set', () => {
  const { state, restore, activateTab } = startup()
  state.activeWorkspaceExecutionHostId = null
  restore()
  expect(activateTab).toHaveBeenCalledExactlyOnceWith('last', expect.anything())
})

it('does not cross hosts when restoring from a remote terminal', () => {
  const { state, restore, activateTab } = startup()
  state.activeWorkspaceExecutionHostId = null
  state.unifiedTabsByWorktree.repo[0].executionHostId = 'ssh:remote'
  state.groupsByWorktree.repo[0].recentTabIds = ['remote', 'last', 'shell']
  restore()
  expect(activateTab).toHaveBeenCalledExactlyOnceWith('remote', expect.anything())
})
