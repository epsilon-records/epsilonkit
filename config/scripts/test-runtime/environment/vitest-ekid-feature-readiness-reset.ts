// A startEkid test that fails partway must not leave latches closed: later tests in the worker would wait 10 s.
import { afterEach } from 'vitest'
import { _resetEkidFeatureReadinessForTests } from '../../../../src/main/runtime/rpc/startup/ekid-readiness'

afterEach(() => {
  _resetEkidFeatureReadinessForTests()
})
