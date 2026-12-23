// Sample plugin runs in a lazily forked plain-Node worker; its default export receives commands, events and capability-gated host API.
export default function activate(epsilonkit) {
  epsilonkit.commands.register('hello-ping', async () => {
    const stored = await epsilonkit.host.call('storage.get', { key: 'pings' })
    const count = (typeof stored?.value === 'number' ? stored.value : 0) + 1
    await epsilonkit.host.call('storage.set', { key: 'pings', value: count })
    // A string result is shown as-is in EpsilonKit; objects are shown as JSON.
    return count === 1 ? 'Pong! First ping.' : `Pong! ${count} pings so far.`
  })

  epsilonkit.events.on('workspace.created', async (payload) => {
    epsilonkit.log(`${payload.kind} created: ${payload.workspaceId} at ${payload.path}`)
    await epsilonkit.host.call('notifications.show', {
      title: 'Workspace created',
      body: payload.path
    })
  })

  epsilonkit.events.on('agent.status.changed', (payload) => {
    epsilonkit.log(
      `agent status: ${payload.state} in ${payload.workspaceId ?? 'unknown workspace'}`
    )
  })
}
