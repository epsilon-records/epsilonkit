import { afterEach, expect, it, vi } from 'vitest'
import { RuntimeClient } from '../runtime/client'
import { APPROVAL_HANDLERS } from './chat-approval'

afterEach(() => {
  vi.restoreAllMocks()
})

it('rejects a stale one-time choice when the same pending item is revised or its host restarts', async () => {
  const item = {
    itemId: 'prompt',
    revision: 1,
    body: {
      kind: 'approval',
      title: 'Run tests?',
      resolution: { state: 'pending' },
      options: [
        { id: 'once', label: 'Yes', intent: 'allow_once' },
        { id: 'always', label: 'Always', intent: 'allow_always' }
      ]
    }
  }
  const page = { items: [item], fence: 1 }
  const client = new RuntimeClient('/tmp/epsilonkit-unused', 1000, null, null)
  vi.spyOn(client, 'call').mockResolvedValue({
    id: 'req',
    ok: true,
    result: { ok: true, page },
    _meta: { runtimeId: 'test' }
  })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const flags = new Map([['session', 's1']])
  const context = { flags, client, cwd: '/', json: true }
  await APPROVAL_HANDLERS['chat approvals'](context)
  const [review] = JSON.parse(String(log.mock.calls[0]?.[0])).result.approvals
  expect(review.options).toEqual([item.body.options[0]])
  flags.set('review', review.token)
  flags.set('option', 'once')
  item.revision++
  await expect(APPROVAL_HANDLERS['chat decide'](context)).rejects.toThrow('changed or expired')
  item.revision--
  page.fence++
  await expect(APPROVAL_HANDLERS['chat decide'](context)).rejects.toThrow('changed or expired')
})
