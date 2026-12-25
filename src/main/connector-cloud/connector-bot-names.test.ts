import { describe, expect, it } from 'vitest'
import { BotSchema, type Bot } from '../../shared/bot-types'
import { connectorBots } from './connector-places'

function bot(id: string, name: string): Bot {
  return BotSchema.parse({
    id,
    name,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: `ws-${id}`,
    agent: 'claude',
    avatar: null,
    paused: false,
    notifications: { needsPermission: false, taskComplete: false, couldNotFinish: false },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1
  })
}

const sentNames = (...names: string[]): string[] =>
  connectorBots({ getBots: () => names.map((name, index) => bot(`bot-${index}`, name)) }).map(
    (sent) => sent.name
  )

describe('the bot names sent to the connector cloud, which names Slack apps after them', () => {
  it('sends First Last without the title', () => {
    expect(
      sentNames(
        'Pepper Quill (Personal Assistant)',
        'Mireya Solano (Product & Engineering Lead, MusicKit)'
      )
    ).toEqual(['Pepper Quill', 'Mireya Solano'])
  })

  it('leaves names that are not First Last (Title) alone', () => {
    const names = ['Pepper Quill', 'Reviewer', 'Deploy (staging)', '(Beta) Scout']
    expect(sentNames(...names)).toEqual(names)
  })

  it('keeps full names when two bots would share one', () => {
    const names = ['Ada Vale (Engineer)', 'ada vale (Designer)', 'Rune Voss (Infrastructure)']
    expect(sentNames(...names)).toEqual([names[0], names[1], 'Rune Voss'])
    expect(sentNames('Ada Vale', 'Ada Vale (Engineer)')).toEqual([
      'Ada Vale',
      'Ada Vale (Engineer)'
    ])
  })
})
