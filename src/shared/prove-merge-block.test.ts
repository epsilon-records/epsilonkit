import { expect, it } from 'vitest'

// Throwaway: proves that a failing test blocks a merge into main (EPSILON-709). Never merge.
it('fails on purpose', () => {
  expect('failing').toBe('passing')
})
