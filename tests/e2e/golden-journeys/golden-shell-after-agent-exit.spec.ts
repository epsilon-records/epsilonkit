import { test } from '../desktop/electron-fixtures/epsilonkit-app'
import { expect } from '@stablyai/playwright-test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { waitForRestoredTerminalInputReady } from '../terminal/readiness/restored-terminal-input-readiness'
import { focusActiveTerminalInput, waitForActivePanePtyId } from '../terminal/input/terminal'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'
import { createTerminalTabFromMenu } from '../terminal/layout/terminal-tab-menu'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

// Split the marker so terminal input echo cannot impersonate successful shell execution.
function buildSplitMarkerEcho(prefix: string, suffix: string): { command: string; marker: string } {
  const command =
    process.platform === 'win32'
      ? `Write-Output ('${prefix}' + '${suffix}')`
      : `echo "${prefix}""${suffix}"`
  return { command, marker: `${prefix}${suffix}` }
}

test('opens a clean live shell after an agent exits', async ({ electronApp, epsilonkitPage }) => {
  if (process.platform === 'linux' && process.env.ORCA_BACKGROUND_LAUNCH === '1') {
    // Hidden Linux windows can stop producing the frames Playwright needs for click stability.
    const window = await electronApp.browserWindow(epsilonkitPage)
    await window.evaluate((win) => win.webContents.setBackgroundThrottling(false))
  }
  await waitForSessionReady(epsilonkitPage)
  await waitForActiveWorktree(epsilonkitPage)
  await ensureTerminalVisible(epsilonkitPage)
  await configureGoldenStubAgent(epsilonkitPage)
  await launchGoldenStubAgentFromNewTab(epsilonkitPage)

  await epsilonkitPage.keyboard.type('exit')
  await epsilonkitPage.keyboard.press('Enter')
  await waitForTerminalOutput(epsilonkitPage, GOLDEN_STUB_EXIT_MARKER, 15_000)

  const tabsBeforeShell = await epsilonkitPage.locator('[data-testid="sortable-tab"]').count()
  await createTerminalTabFromMenu(epsilonkitPage)
  await expect(epsilonkitPage.locator('[data-testid="sortable-tab"]')).toHaveCount(
    tabsBeforeShell + 1
  )
  const shellPtyId = await waitForActivePanePtyId(epsilonkitPage)
  // A bound pane can precede transport readiness; wait or marker keystrokes may be dropped.
  expect(await waitForRestoredTerminalInputReady(epsilonkitPage, shellPtyId)).toBe(true)

  const afterAgent = buildSplitMarkerEcho('after-', 'agent')
  await focusActiveTerminalInput(epsilonkitPage)
  await epsilonkitPage.keyboard.type(afterAgent.command)
  await epsilonkitPage.keyboard.press('Enter')
  await waitForTerminalOutput(epsilonkitPage, afterAgent.marker, 15_000)

  const afterShiftEnter = buildSplitMarkerEcho('after-shift-', 'enter')
  await epsilonkitPage.keyboard.press('Shift+Enter')
  await epsilonkitPage.keyboard.type(afterShiftEnter.command)
  await epsilonkitPage.keyboard.press('Enter')
  await waitForTerminalOutput(epsilonkitPage, afterShiftEnter.marker, 15_000)
  await expect(epsilonkitPage.locator('[data-testid="sortable-tab"]')).toHaveCount(
    tabsBeforeShell + 1
  )
})
