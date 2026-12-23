import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import type { Bot } from '../../shared/bot-types'
import type { BotUpdateParams } from '../../shared/rpc-contract/bots-params'
import { getRuntimeMetadataPath } from '../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import { runCliMain } from '../cli-main'

it('sends name and slug through bots.update and surfaces host refusals', async () => {
  const profile = await mkdtemp(join(tmpdir(), 'orca-bot-rename-'))
  const windows = process.platform === 'win32'
  const endpoint = windows
    ? `\\\\.\\pipe\\orca-bot-rename-${randomUUID()}`
    : join(profile, 'runtime.sock')
  const runtimeId = 'bot-rename-test-runtime'
  const bot: Pick<Bot, 'id' | 'name' | 'folder'> = {
    id: 'bot:fixture',
    name: 'Fixture bot',
    folder: 'fixture-bot'
  }
  let hostRefusal: { code: string; message: string } | null = null
  const seenUpdates: BotUpdateParams['updates'][] = []
  const server = createServer((socket) => {
    socket.setEncoding('utf8')
    let input = ''
    socket.on('data', (chunk: string) => {
      input += chunk
      if (!input.endsWith('\n')) {
        return
      }
      const request: { id: string; method: string; params?: BotUpdateParams } = JSON.parse(input)
      const meta = { id: request.id, _meta: { runtimeId } }
      if (request.method === 'bots.list') {
        socket.end(`${JSON.stringify({ ...meta, ok: true, result: { bots: [bot] } })}\n`)
        return
      }
      if (request.method === 'bots.update' && request.params?.botId === bot.id) {
        seenUpdates.push(request.params.updates)
        if (hostRefusal) {
          socket.end(`${JSON.stringify({ ...meta, ok: false, error: hostRefusal })}\n`)
          return
        }
        if (request.params.updates.name !== undefined) {
          bot.name = request.params.updates.name
        }
        if (request.params.updates.folder !== undefined) {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fixture bot's update shape.
          ;(bot as { folder: string }).folder = request.params.updates.folder
        }
        socket.end(`${JSON.stringify({ ...meta, ok: true, result: { bot } })}\n`)
        return
      }
      socket.end(
        `${JSON.stringify({ ...meta, ok: false, error: { code: 'internal_error', message: 'Fixture host refused the update' } })}\n`
      )
    })
  })
  const originalExitCode = process.exitCode
  const output = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubEnv('ORCA_USER_DATA_PATH', profile)
  try {
    server.listen(endpoint)
    await once(server, 'listening')
    await writeFile(
      getRuntimeMetadataPath(profile),
      JSON.stringify({
        runtimeId,
        pid: process.pid,
        authToken: 'fixture',
        startedAt: 1,
        transports: [{ kind: windows ? 'named-pipe' : 'unix', endpoint }]
      }),
      { mode: 0o600 }
    )

    const rename = async (...args: string[]) => {
      process.exitCode = undefined
      await runCliMain(
        ['bot', 'rename', '--bot', bot.name, '--environment', 'local', '--json', ...args],
        profile
      )
      return JSON.parse(output.mock.lastCall![0])
    }

    expect(await rename()).toMatchObject({
      ok: false,
      error: { code: 'invalid_argument', message: expect.stringContaining('--name') }
    })

    expect(await rename('--slug', 'code-reviewer')).toMatchObject({
      ok: true,
      result: { bot: { folder: 'code-reviewer' } }
    })
    expect(seenUpdates.at(-1)).toEqual({ folder: 'code-reviewer' })

    expect(await rename('--name', 'Code Reviewer')).toMatchObject({
      ok: true,
      result: { bot: { name: 'Code Reviewer' } }
    })
    expect(seenUpdates.at(-1)).toEqual({ name: 'Code Reviewer' })

    hostRefusal = { code: 'bot_folder_taken', message: 'bot_folder_taken' }
    expect(await rename('--slug', 'other')).toMatchObject({
      ok: false,
      error: { code: 'bot_folder_taken' }
    })
    hostRefusal = { code: 'bot_slug_invalid', message: 'bot_slug_invalid' }
    expect(await rename('--slug', 'bad')).toMatchObject({
      ok: false,
      error: { code: 'bot_slug_invalid' }
    })
  } finally {
    process.exitCode = originalExitCode
    output.mockRestore()
    vi.unstubAllEnvs()
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(profile, { recursive: true })
  }
})
