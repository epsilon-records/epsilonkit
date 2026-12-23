import { expect } from '@stablyai/playwright-test'
import { waitForSessionReady } from '../desktop/renderer-probes/store'
import { bands, rail, test } from './rail-page-workbench-fixture'

test('The rail still respects an unsaved Settings draft', async ({ epsilonkitPage }) => {
  await epsilonkitPage.setViewportSize({ width: 1280, height: 800 })
  await waitForSessionReady(epsilonkitPage)
  await epsilonkitPage.evaluate(async () => {
    const state = window.__store!.getState()
    await state.updateSettings({ experimentalAppRail: true, showTasksButton: true })
    state.openSettingsTarget({ pane: 'git', repoId: null })
    state.openSettingsPage()
  })
  const commandTemplate = epsilonkitPage.getByRole('textbox', { name: 'Command template' }).first()
  await expect(commandTemplate).toBeVisible()
  const original = await commandTemplate.inputValue()
  await commandTemplate.fill('Print the example label')
  await rail(epsilonkitPage, 'tasks').click()
  const confirmation = epsilonkitPage.getByRole('dialog', { name: 'Discard unsaved AI settings?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(commandTemplate).toHaveValue('Print the example label')
  await commandTemplate.fill(original)
  await rail(epsilonkitPage, 'tasks').click()
  await expect(bands(epsilonkitPage).header.getByRole('heading', { name: 'Tasks' })).toBeVisible()
})
