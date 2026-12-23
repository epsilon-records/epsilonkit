import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoveLocalWorktreeMarkerOptions } from './local-worktree-filesystem'

const PARSE_ORCA_GITDIR_LINE = [
  'epsilonkit_line=$(LC_ALL=C head -n 1 ./.git)',
  'epsilonkit_line="${epsilonkit_line%"${epsilonkit_line##*[![:space:]]}"}"',
  'case "$epsilonkit_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) epsilonkit_gitdir=${epsilonkit_line#*:}; epsilonkit_gitdir="${epsilonkit_gitdir#"${epsilonkit_gitdir%%[![:space:]]*}"}" ;; *) epsilonkit_gitdir="" ;; esac'
].join(' && ')

const VERIFY_MARKER_BATCH_AND_RM = quotePosixShell(
  [
    'epsilonkit_t=$1; epsilonkit_rm=$2; epsilonkit_mid=$3; epsilonkit_sgd=$4; shift 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_t" 2>/dev/null)" = "$epsilonkit_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$epsilonkit_rm" ] || exit 4;',
    "if epsilonkit_m=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$epsilonkit_m\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac;",
    '[ "${epsilonkit_m#*#}" = "$epsilonkit_mid" ] || exit 4;',
    'epsilonkit_line=$(LC_ALL=C head -n 1 ./.git) || exit 4;',
    'epsilonkit_line="${epsilonkit_line%"${epsilonkit_line##*[![:space:]]}"}";',
    'case "$epsilonkit_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) epsilonkit_gd=${epsilonkit_line#*:}; epsilonkit_gd="${epsilonkit_gd#"${epsilonkit_gd%%[![:space:]]*}"}" ;; *) epsilonkit_gd="" ;; esac;',
    '[ "$epsilonkit_gd" = "$epsilonkit_sgd" ] || exit 4;',
    'LC_ALL=C exec rm -rf -- "$@";',
    "else case \"$epsilonkit_m\" in *': No such file or directory'|*': Not a directory') exit 0 ;; *) printf '%s\\n' \"$epsilonkit_m\" >&2; exit 1 ;; esac; fi"
  ].join(' ')
)

const VERIFY_MARKERLESS_BATCH_AND_RM = quotePosixShell(
  [
    'epsilonkit_t=$1; epsilonkit_rm=$2; shift 2;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_t" 2>/dev/null)" = "$epsilonkit_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$epsilonkit_rm" ] || exit 4;',
    "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;",
    'LC_ALL=C exec rm -rf -- "$@"'
  ].join(' ')
)

// Pin the sweep to a subshell cwd verified against epsilonkit_root_meta, re-verify before each rm batch, and exit the subshell before rmdir (#16463).
export function buildWslMarkerLastScript(
  target: string,
  {
    expectedMarker,
    forbidAnyMarker = false,
    expectedRoot,
    requireMarker = false
  }: RemoveLocalWorktreeMarkerOptions
): string {
  const expectedClause = forbidAnyMarker
    ? ' || true'
    : expectedMarker !== undefined
      ? ` || [ "$epsilonkit_gitdir#$epsilonkit_marker_ino" != ${quotePosixShell(expectedMarker)} ]`
      : ''
  const expectedRootClause =
    expectedRoot !== undefined
      ? `if [ "\${epsilonkit_root_meta#*#}" != ${quotePosixShell(expectedRoot)} ]; then exit 4; fi;`
      : ''
  const markerlessBranch = requireMarker
    ? "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;"
    : [
        "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi &&",
        `epsilonkit_find_status=0; LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKERLESS_BATCH_AND_RM} sh "$epsilonkit_target" "$epsilonkit_root_meta" {} + || epsilonkit_find_status=$?;`,
        'epsilonkit_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_target") || exit $? &&',
        'case "$epsilonkit_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
        'if [ "$epsilonkit_cur_root" != "$epsilonkit_root_meta" ]; then exit 4; fi &&',
        "if epsilonkit_after=$(LC_ALL=C stat -c '%F' -- ./.git 2>&1); then exit 4;",
        'else case "$epsilonkit_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$epsilonkit_find_status" -ne 0 ]; then exit "$epsilonkit_find_status"; fi ;; *) printf \'%s\\n\' "$epsilonkit_after" >&2; exit 1 ;; esac; fi;'
      ].join(' ')
  return [
    `epsilonkit_target=${target};`,
    'epsilonkit_root_meta=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_target") || exit $?;',
    'case "$epsilonkit_root_meta" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    expectedRootClause,
    '( cd -P -- "$epsilonkit_target" || exit $?;',
    "epsilonkit_pwd_meta=$(LC_ALL=C stat -c '%F#%d:%i' -- .) || exit $?;",
    'if [ "$epsilonkit_pwd_meta" != "$epsilonkit_root_meta" ]; then exit 4; fi;',
    "if epsilonkit_meta=$(LC_ALL=C stat -c '%F#%d:%i#%i' -- ./.git 2>&1); then epsilonkit_has_git=1;",
    "else case \"$epsilonkit_meta\" in *': No such file or directory'|*': Not a directory') epsilonkit_has_git=0 ;; *) printf '%s\\n' \"$epsilonkit_meta\" >&2; exit 1 ;; esac; fi;",
    'if [ "$epsilonkit_has_git" = 1 ]; then',
    "case \"$epsilonkit_meta\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'epsilonkit_rest=${epsilonkit_meta#*#} && epsilonkit_marker_id=${epsilonkit_rest%#*} && epsilonkit_marker_ino=${epsilonkit_rest#*#} &&',
    `${PARSE_ORCA_GITDIR_LINE} &&`,
    `if [ -z "$epsilonkit_gitdir" ]${expectedClause}; then exit 4; fi &&`,
    'epsilonkit_saved_gitdir=$epsilonkit_gitdir &&',
    `epsilonkit_find_status=0; if [ -n "$(LC_ALL=C find -P . -mindepth 1 -maxdepth 1 -name .git -print)" ]; then LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$epsilonkit_target" "$epsilonkit_root_meta" "$epsilonkit_marker_id" "$epsilonkit_saved_gitdir" {} + || epsilonkit_find_status=$?; else LC_ALL=C find -P . -mindepth 1 -maxdepth 1 \\( ! -iname .git -o ! -samefile ./.git \\) -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$epsilonkit_target" "$epsilonkit_root_meta" "$epsilonkit_marker_id" "$epsilonkit_saved_gitdir" {} + || epsilonkit_find_status=$?; fi;`,
    'epsilonkit_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_target") || exit $? &&',
    'case "$epsilonkit_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
    'if [ "$epsilonkit_cur_root" != "$epsilonkit_root_meta" ]; then exit 4; fi &&',
    "if epsilonkit_after=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$epsilonkit_after\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'if [ "${epsilonkit_after#*#}" != "$epsilonkit_marker_id" ]; then exit 4; fi &&',
    `${PARSE_ORCA_GITDIR_LINE} &&`,
    'if [ "$epsilonkit_gitdir" != "$epsilonkit_saved_gitdir" ]; then exit 4; fi &&',
    'if [ "$epsilonkit_find_status" -ne 0 ]; then exit "$epsilonkit_find_status"; fi &&',
    'LC_ALL=C rm -f -- ./.git;',
    'else case "$epsilonkit_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$epsilonkit_find_status" -ne 0 ]; then exit "$epsilonkit_find_status"; fi ;; *) printf \'%s\\n\' "$epsilonkit_after" >&2; exit 1 ;; esac; fi;',
    'else',
    markerlessBranch,
    'fi ) || exit $?;',
    'epsilonkit_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_target") || exit $?;',
    'case "$epsilonkit_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    'if [ "$epsilonkit_cur_root" != "$epsilonkit_root_meta" ]; then exit 4; fi;',
    'if ! LC_ALL=C rmdir -- "$epsilonkit_target"; then',
    'if LC_ALL=C stat -c \'%F\' -- "$epsilonkit_target/.git" >/dev/null 2>&1; then exit 4; fi;',
    'epsilonkit_after_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$epsilonkit_target" 2>/dev/null || true);',
    'if [ -n "$epsilonkit_after_root" ] && [ "$epsilonkit_after_root" != "$epsilonkit_root_meta" ]; then exit 4; fi;',
    'if [ -n "$(LC_ALL=C ls -A -- "$epsilonkit_target" 2>/dev/null)" ]; then exit 5; fi;',
    'exit 1;',
    'fi'
  ]
    .filter(Boolean)
    .join(' ')
}
