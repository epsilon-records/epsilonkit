import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from '../desktop/electron-fixtures/epsilonkit-app'
import { expect } from '@stablyai/playwright-test'
import {
  activateGoldenWorktree,
  cleanupGoldenWorktree,
  createGoldenWorktree
} from './golden-source-control'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

const README_PATH = 'README.md'

test('@golden opens, edits, saves, and reopens a tracked file', async ({
  epsilonkitPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const fixture = createGoldenWorktree(testRepoPath, 'file-save')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  const sentinel = `Golden file save ${Date.now()}`
  const readmePath = path.join(fixture.worktreePath, README_PATH)

  await waitForSessionReady(epsilonkitPage)
  await activateGoldenWorktree(epsilonkitPage, testRepoPath, fixture.worktreePath)
  await epsilonkitPage.evaluate(() => {
    const state = window.__store?.getState()
    state?.setRightSidebarTab('source-control')
    state?.setRightSidebarOpen(true)
  })
  await epsilonkitPage.getByRole('button', { name: 'Explorer' }).click()

  const explorer = epsilonkitPage.locator('[data-epsilonkit-explorer-shell]')
  // Why: after save the row's full text is "README.md M" from the git badge.
  const readmeRow = explorer.locator('[data-file-explorer-row]').filter({
    has: epsilonkitPage.getByText(README_PATH, { exact: true })
  })
  await expect(readmeRow).toBeVisible({ timeout: 10_000 })
  await readmeRow.click()

  await expect(epsilonkitPage.locator('.editor-header-path').first()).toContainText(README_PATH, {
    timeout: 20_000
  })
  const editor = epsilonkitPage.locator('.rich-markdown-editor')
  await expect(editor).toBeVisible({ timeout: 25_000 })
  await expect(editor).toContainText('EpsilonKit E2E Test Repo')
  await editor.click()
  await epsilonkitPage.keyboard.press('ControlOrMeta+End')
  await epsilonkitPage.keyboard.press('Enter')
  await epsilonkitPage.keyboard.type(sentinel)
  await epsilonkitPage.keyboard.press('ControlOrMeta+S')

  await expect.poll(() => readFileSync(readmePath, 'utf8'), { timeout: 10_000 }).toContain(sentinel)
  const readmeTab = epsilonkitPage.locator('[data-tab-id]').filter({ hasText: README_PATH }).last()
  await readmeTab.getByRole('button', { name: 'Close tab' }).click()
  await expect(
    epsilonkitPage.locator('.editor-header-path').filter({ hasText: README_PATH })
  ).toHaveCount(0)

  await readmeRow.click()
  await expect(epsilonkitPage.locator('.rich-markdown-editor')).toContainText(sentinel, {
    timeout: 25_000
  })
  await expect(explorer).toBeVisible()
  await expect(readmeRow).toBeVisible()
  await expect(
    epsilonkitPage.getByText(path.basename(testRepoPath), { exact: true }).first()
  ).toBeVisible()
})
