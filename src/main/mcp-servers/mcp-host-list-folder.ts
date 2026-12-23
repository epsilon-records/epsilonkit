import { join } from 'node:path'
import { getProfileUserDataPath } from '../epsilonkit-profiles/profile-storage-paths'

/** `<userData>/mcp-servers`; the host's MCP list is `.orca/bot-tools.json` inside, as in a bot's home. */
export const mcpHostListFolder = (): string => join(getProfileUserDataPath(), 'mcp-servers')
