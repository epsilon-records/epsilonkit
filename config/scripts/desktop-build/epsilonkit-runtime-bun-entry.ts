import process from 'node:process'
import {
  isEpsilonKitInternalChildName,
  ORCA_INTERNAL_CHILD_FLAG
} from '../../../src/shared/runtime/ekid-internal-child'
import { enableZodJitlessForBunAot } from '../../../src/shared/schema/lazy-zod-schema'

enableZodJitlessForBunAot()

async function runCli(args: readonly string[]): Promise<void> {
  process.argv = [process.argv[0] ?? process.execPath, process.execPath, ...args]
  const cliCwd =
    typeof process.env.ORCA_CLI_CWD === 'string' && process.env.ORCA_CLI_CWD.length > 0
      ? process.env.ORCA_CLI_CWD
      : process.cwd()
  if (args[0] === 'mcp' && args[1] === 'stdio-bridge') {
    const { main } = await import('../../../src/cli/index')
    await main([...args], cliCwd)
    return
  }
  await import('../../../src/cli/runtime/app-launch/packaged-cli-interpreter')
  const { runCliExecutable } = await import('../../../src/cli/cli-main')
  await runCliExecutable([...args], cliCwd)
}

async function bootDesktopBunAotRuntime(): Promise<void> {
  if (process.argv[2] === ORCA_INTERNAL_CHILD_FLAG) {
    const childName = process.argv[3] ?? ''
    const remainingArgs = process.argv.slice(4)
    if (!isEpsilonKitInternalChildName(childName)) {
      process.stderr.write(`Unknown internal EpsilonKit child target: ${childName}\n`)
      process.exit(1)
    }
    if (childName === 'cli') {
      await runCli(remainingArgs)
      return
    }
    // Bun reads BUN_OPTIONS before JS starts; clear our internal --smol marker on non-CLI internal children only.
    if (process.env.BUN_OPTIONS === '--smol') {
      delete process.env.BUN_OPTIONS
    }
    const { dispatchEkidInternalMainChild } =
      await import('../ekid-distribution/server-bundle/ekid-internal-child-dispatch')
    await dispatchEkidInternalMainChild(childName, remainingArgs)
    return
  }

  // Default mode: act directly as the `eki` CLI binary.
  await runCli(process.argv.slice(2))
}

void bootDesktopBunAotRuntime().catch((error: unknown) => {
  console.error('[epsilonkit-runtime] Fatal startup error:', error)
  process.exit(1)
})
