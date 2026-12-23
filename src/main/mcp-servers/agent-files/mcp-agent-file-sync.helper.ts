import type { AgentMcpConfigContext } from '../agent-configs/agent-mcp-config-locations'
import type { McpAgentFileLedger } from './mcp-agent-file-ledger'

export type McpAgentFileSyncDeps = {
  /** The host list's folder. */
  folder: string
  userDataPath: string
  /** This app's CLI; null when it can't be found, so no entry can be written. */
  launcher: string | null
  context: AgentMcpConfigContext
  ledger: McpAgentFileLedger
  log: (message: string) => void
}
