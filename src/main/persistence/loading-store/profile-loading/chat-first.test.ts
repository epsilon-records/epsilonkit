import { expect, it } from 'vitest'
import { getDefaultPersistedState } from '../../../../shared/orca-profiles/constants'
import { LoadedCohortMigrationOperations } from './loaded-cohort-migrations'

it('opens a new profile in chat without the interface wizard', () => {
  const state = new LoadedCohortMigrationOperations({ loadNeedsSave: false }).migrateCohortSeeds(
    getDefaultPersistedState('/home/dev'),
    false
  )
  expect(state.settings).toMatchObject({
    agentDefaultSurface: 'chat',
    showThreadsSection: true
  })
  expect(state.onboarding.closedAt).toBeTruthy()
})
it('keeps the existing terminal preference', () => {
  const existing = getDefaultPersistedState('/home/dev')
  existing.settings.agentDefaultSurface = 'terminal'
  existing.settings.showThreadsSection = false
  existing.onboarding.closedAt = 1234
  const state = new LoadedCohortMigrationOperations({ loadNeedsSave: false }).migrateCohortSeeds(
    existing,
    true
  )
  expect(state.settings).toMatchObject({
    agentDefaultSurface: 'terminal',
    showThreadsSection: false
  })
  expect(state.onboarding.closedAt).toBe(1234)
})
