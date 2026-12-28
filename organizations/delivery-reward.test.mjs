import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliveryReward } from './delivery-reward.mjs'
const at = seconds => new Date(seconds * 1000).toISOString()
const good = { ticketCreatedAt: at(0), prOpenedAt: at(0), mergedAt: at(0), publishedAt: at(3600),
  verifiedAt: at(90000), mergeSha: 'a'.repeat(40), deployedSha: 'a'.repeat(40),
  requiredChecks: true, independentReview: true, authorizedRelease: true,
  productionSmokeTest: true, completeScope: true, stable24h: true, rolledBack: false, regression: false }
test('zero is the upper bound and subminute time is measured', () => {
  const values = [0, 0.1, 1, 60, 3600].map(t => deliveryReward({...good,publishedAt:at(t)}).points)
  assert.equal(values[0],100)
  assert.equal(values.at(-1),50)
  assert.ok(values.every((x,i) => !i || x < values[i-1]))
})
test('every field is mandatory', () => {
  for (const key of Object.keys(good)) assert.equal(deliveryReward({...good,[key]:undefined}).points,0,key)
})
test('failure or invalid evidence cannot earn points', () => {
  for (const change of [{rolledBack:true},{regression:true},{independentReview:false},{requiredChecks:false},
    {completeScope:false},{productionSmokeTest:false},{authorizedRelease:false},{stable24h:false},
    {verifiedAt:at(89999)},{ticketCreatedAt:at(5)},{deployedSha:'b'.repeat(40)},{mergedAt:'invalid'}])
    assert.equal(deliveryReward({...good,...change}).points,0)
})
