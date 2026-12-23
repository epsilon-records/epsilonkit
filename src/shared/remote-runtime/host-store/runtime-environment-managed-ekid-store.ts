import type * as core from './runtime-environment-managed-ekid-operations'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function addManagedEkidEnvironment(
  ...args: Parameters<typeof core.addManagedEkidEnvironment>
): Promise<ReturnType<typeof core.addManagedEkidEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'addManagedEkidEnvironment',
    args
  })
  if (reply.operation !== 'addManagedEkidEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeManagedEkidEnvironment(
  ...args: Parameters<typeof core.removeManagedEkidEnvironment>
): Promise<ReturnType<typeof core.removeManagedEkidEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeManagedEkidEnvironment',
    args
  })
  if (reply.operation !== 'removeManagedEkidEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function refreshManagedEkidPairing(
  ...args: Parameters<typeof core.refreshManagedEkidPairing>
): Promise<ReturnType<typeof core.refreshManagedEkidPairing>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'refreshManagedEkidPairing',
    args
  })
  if (reply.operation !== 'refreshManagedEkidPairing') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function moveManagedEkidLocalPort(
  ...args: Parameters<typeof core.moveManagedEkidLocalPort>
): Promise<ReturnType<typeof core.moveManagedEkidLocalPort>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'moveManagedEkidLocalPort',
    args
  })
  if (reply.operation !== 'moveManagedEkidLocalPort') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function recordManagedEkidMigration(
  ...args: Parameters<typeof core.recordManagedEkidMigration>
): Promise<ReturnType<typeof core.recordManagedEkidMigration>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'recordManagedEkidMigration',
    args
  })
  if (reply.operation !== 'recordManagedEkidMigration') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
