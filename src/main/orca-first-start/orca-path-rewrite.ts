import type { OrcaSetupLocation } from './orca-setup-location'

export type PathRewrite = (text: string) => string

/** Folders inside Orca's userData that are copied; other paths there keep pointing at Orca. */
export const COPIED_USER_DATA_FOLDERS = [
  'agent-session-attachments',
  'bot-linked-skills',
  'bot-memory-history',
  'bot-slack-icons'
] as const

export function orcaPathReplacements(
  source: OrcaSetupLocation,
  target: OrcaSetupLocation
): [from: string, to: string][] {
  return ['/', '\\'].flatMap((separator): [string, string][] => [
    ...COPIED_USER_DATA_FOLDERS.map((folder): [string, string] => [
      `${source.userData}${separator}${folder}`,
      `${target.userData}${separator}${folder}`
    ]),
    [
      `${source.home}${separator}bots${separator}`,
      `${target.home}${separator}bots${separator}`
    ]
  ])
}

export function createPathRewrite(
  source: OrcaSetupLocation,
  target: OrcaSetupLocation
): PathRewrite {
  const replacements = orcaPathReplacements(source, target)
  return (text) =>
    replacements.reduce((result, [from, to]) => result.replaceAll(from, to), text)
}

/** Rewrites every string and key, because workspace ids can hold a folder path. */
export function rewritePathsDeep(value: unknown, rewrite: PathRewrite): unknown {
  if (typeof value === 'string') {
    return rewrite(value)
  }
  if (Array.isArray(value)) {
    return value.map((entry) => rewritePathsDeep(entry, rewrite))
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [rewrite(key), rewritePathsDeep(entry, rewrite)])
    )
  }
  return value
}
