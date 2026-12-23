// Encode only on folder changes; re-send each prompt so a child shell's report cannot stick.
export const BASH_CWD_REPORT_BLOCK = `__epsilonkit_osc133_cwd_report() {
  if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" ]]; then
    # Virtual MSYS mounts need a native path probe; never publish them as Windows root folders.
    case "$PWD" in /[A-Za-z]|/[A-Za-z]/*|//*) ;; *) return 0 ;; esac
  fi
  if [[ "$PWD" != "\${__epsilonkit_cwd_reported-}" ]]; then
    __epsilonkit_cwd_reported=$PWD
    local LC_ALL=C __epsilonkit_e= __epsilonkit_c __epsilonkit_i
    for (( __epsilonkit_i = 0; __epsilonkit_i < \${#PWD}; __epsilonkit_i++ )); do
      __epsilonkit_c=\${PWD:__epsilonkit_i:1}
      case $__epsilonkit_c in
        [A-Za-z0-9/._~-]) __epsilonkit_e+=$__epsilonkit_c ;;
        *) builtin printf -v __epsilonkit_c '%d' "'$__epsilonkit_c"; builtin printf -v __epsilonkit_c '%%%02X' $(( __epsilonkit_c & 255 )); __epsilonkit_e+=$__epsilonkit_c ;;
      esac
    done
    if [[ -n "\${MSYSTEM:-}" && -z "\${WSL_DISTRO_NAME:-}" && "$__epsilonkit_e" != //* ]]; then
      __epsilonkit_e="/\${__epsilonkit_e:1:1}:/\${__epsilonkit_e:3}"
    fi
    __epsilonkit_cwd_encoded=$__epsilonkit_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__epsilonkit_cwd_encoded-}"
}`

export const ZSH_CWD_REPORT_BLOCK = `__epsilonkit_cwd_report() {
  builtin emulate -L zsh
  builtin setopt no_multibyte
  if [[ $PWD != \${__epsilonkit_cwd_reported-} ]]; then
    builtin typeset -g __epsilonkit_cwd_reported=$PWD
    local __epsilonkit_e= __epsilonkit_c __epsilonkit_i
    for (( __epsilonkit_i = 1; __epsilonkit_i <= $#PWD; __epsilonkit_i++ )); do
      __epsilonkit_c=$PWD[__epsilonkit_i]
      case $__epsilonkit_c in
        ([A-Za-z0-9/._~-]) __epsilonkit_e+=$__epsilonkit_c ;;
        (*) builtin printf -v __epsilonkit_c '%d' "'$__epsilonkit_c"; builtin printf -v __epsilonkit_c '%%%02X' $(( __epsilonkit_c & 255 )); __epsilonkit_e+=$__epsilonkit_c ;;
      esac
    done
    builtin typeset -g __epsilonkit_cwd_encoded=$__epsilonkit_e
  fi
  builtin printf '\\033]7;file://localhost%s\\007' "\${__epsilonkit_cwd_encoded-}"
}`
