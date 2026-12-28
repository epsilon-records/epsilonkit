// RSI team feedback only. The caller must supply independently verified evidence.
const gates = ['requiredChecks', 'independentReview', 'authorizedRelease',
  'productionSmokeTest', 'completeScope', 'stable24h']
export function deliveryReward(record) {
  if (!record || typeof record !== 'object') return { status: 'unverified', points: 0 }
  if (record.rolledBack === true || record.regression === true ||
      gates.some(key => record[key] === false)) return { status: 'failed', points: 0 }
  const times = ['ticketCreatedAt', 'prOpenedAt', 'mergedAt', 'publishedAt', 'verifiedAt']
    .map(key => typeof record[key] === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(record[key])
      ? Date.parse(record[key]) : NaN)
  if (times.some((time,i) => !Number.isFinite(time) || (i && time < times[i-1])) ||
      record.rolledBack !== false || record.regression !== false ||
      gates.some(key => record[key] !== true) ||
      !/^[0-9a-f]{40}$/.test(record.mergeSha ?? '') || record.mergeSha !== record.deployedSha ||
      times[4]-times[3] < 86400000) return { status: 'unverified', points: 0 }
  const seconds = (times[3]-times[0])/1000
  return { status: 'verified', seconds, points: 100/(1+seconds/3600) }
}
