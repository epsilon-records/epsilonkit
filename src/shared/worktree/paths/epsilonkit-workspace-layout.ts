export type EpsilonKitWorkspaceLayout = {
  path: string
  nestWorkspaces: boolean
}

export function normalizeWorkspaceDirHistory(value: unknown): EpsilonKitWorkspaceLayout[] {
  return Array.isArray(value) ? value.filter(isEpsilonKitWorkspaceLayout) : []
}

function isEpsilonKitWorkspaceLayout(value: unknown): value is EpsilonKitWorkspaceLayout {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'nestWorkspaces' in value &&
    typeof value.nestWorkspaces === 'boolean'
  )
}
