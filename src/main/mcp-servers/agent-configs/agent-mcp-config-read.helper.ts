import type { AgentMcpConfigEntry } from '../../../shared/mcp/agent-mcp-config-entry'
import type { AgentMcpConfigLocation } from './agent-mcp-config-locations'

export type AgentMcpConfigSource = AgentMcpConfigLocation & {
  /** The key path of the entry itself in the file. */
  keyPath: string[]
  projectPath?: string
  disabled: boolean
}

export type AgentMcpConfigServer = AgentMcpConfigEntry & { source: AgentMcpConfigSource }
