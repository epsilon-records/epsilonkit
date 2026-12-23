import { quotePosixShell } from '../launch/shell-argument-quoting'

export type PosixCommandPathLookupTarget =
  | { kind: 'literal'; value: string }
  | { kind: 'shell-variable'; name: string }

const SHELL_VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

export type PosixCommandPathLookupOptions = {
  /** Skip Windows-mounted PATH entries during WSL search, not after the first hit: otherwise a Windows CLI masks a later guest CLI.
   * Use mount metadata, not /mnt spelling, because automount roots vary and ordinary Linux may use /mnt. */
  skipWindowsMountDirs?: boolean
  /** Test seam: the mount table read for `skipWindowsMountDirs`. */
  mountTable?: string
}

export function buildPosixCommandPathLookupScript(
  target: PosixCommandPathLookupTarget,
  options: PosixCommandPathLookupOptions = {}
): string {
  const commandAssignment = buildCommandAssignment(target)
  // Recognize drvfs/9p/virtiofs independent of mount root. Cache the table once per shell with ${x+set}, including empty results:
  // callers loop over every agent, and one awk fork each previously spent 36 probes’ 10s budget.
  // Builtins only: minimal distros ship no awk (#65477).
  const mountPrelude = options.skipWindowsMountDirs
    ? [
        `[ "\${_epsilonkit_win_mounts+set}" = set ] || { _epsilonkit_win_mounts=; while read -r _epsilonkit_mount_source _epsilonkit_mount_dir _epsilonkit_mount_type _epsilonkit_mount_rest; do case "$_epsilonkit_mount_type" in drvfs | 9p | virtiofs) _epsilonkit_win_mounts="$_epsilonkit_win_mounts $_epsilonkit_mount_dir" ;; esac; done < ${quotePosixShell(options.mountTable ?? '/proc/mounts')}; } 2>/dev/null || :`
      ]
    : []
  const skipMountComponent = options.skipWindowsMountDirs
    ? [
        '      for _epsilonkit_win_mount in $_epsilonkit_win_mounts; do',
        '        case "$_epsilonkit_lookup_component/" in',
        '          "$_epsilonkit_win_mount"/*) _epsilonkit_lookup_component= ;;',
        '        esac',
        '      done',
        '      if [ -z "$_epsilonkit_lookup_component" ]; then',
        '        [ -n "$_epsilonkit_lookup_has_more" ] || break',
        '        continue',
        '      fi'
      ]
    : []
  // Shell command resolution can be masked by aliases, functions, and builtins, so inspect PATH.
  return [
    `_epsilonkit_lookup_command=${commandAssignment}`,
    'resolved=',
    ...mountPrelude,
    'case "$_epsilonkit_lookup_command" in',
    '  */*)',
    '    case "$_epsilonkit_lookup_command" in',
    '      /*) _epsilonkit_lookup_candidate=$_epsilonkit_lookup_command ;;',
    '      *) _epsilonkit_lookup_candidate=${PWD%/}/$_epsilonkit_lookup_command ;;',
    '    esac',
    '    if [ -x "$_epsilonkit_lookup_candidate" ] && [ ! -d "$_epsilonkit_lookup_candidate" ]; then',
    '      resolved=$_epsilonkit_lookup_candidate',
    '    fi',
    '    ;;',
    '  *)',
    '    _epsilonkit_lookup_remaining=${PATH-}',
    '    while :; do',
    '      case "$_epsilonkit_lookup_remaining" in',
    '        *:*)',
    '          _epsilonkit_lookup_component=${_epsilonkit_lookup_remaining%%:*}',
    '          _epsilonkit_lookup_remaining=${_epsilonkit_lookup_remaining#*:}',
    '          _epsilonkit_lookup_has_more=1',
    '          ;;',
    '        *)',
    '          _epsilonkit_lookup_component=$_epsilonkit_lookup_remaining',
    '          _epsilonkit_lookup_has_more=',
    '          ;;',
    '      esac',
    ...skipMountComponent,
    '      [ -n "$_epsilonkit_lookup_component" ] || _epsilonkit_lookup_component=.',
    '      case "$_epsilonkit_lookup_component" in',
    '        /*) _epsilonkit_lookup_candidate=$_epsilonkit_lookup_component/$_epsilonkit_lookup_command ;;',
    '        *) _epsilonkit_lookup_candidate=${PWD%/}/$_epsilonkit_lookup_component/$_epsilonkit_lookup_command ;;',
    '      esac',
    '      if [ -x "$_epsilonkit_lookup_candidate" ] && [ ! -d "$_epsilonkit_lookup_candidate" ]; then',
    '        resolved=$_epsilonkit_lookup_candidate',
    '        break',
    '      fi',
    '      [ -n "$_epsilonkit_lookup_has_more" ] || break',
    '    done',
    '    ;;',
    'esac'
  ].join('\n')
}

function buildCommandAssignment(target: PosixCommandPathLookupTarget): string {
  if (target.kind === 'literal') {
    return quotePosixShell(target.value)
  }
  if (!SHELL_VARIABLE_NAME_PATTERN.test(target.name)) {
    throw new Error(`Invalid shell variable name: ${target.name}`)
  }
  return `\${${target.name}-}`
}
