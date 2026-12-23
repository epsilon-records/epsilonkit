export type ApprovedDirectorySnapshot = {
  rootIdentity: string
  treeSnapshot: string
  policySnapshot: string
  gitInfoExcludePath?: string | null
  extraPolicyFiles?: readonly string[]
}
