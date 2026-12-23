import { basename, win32 as pathWin32 } from 'node:path'

export const POSIX_SHELL_STARTUP_COMMAND_ENV = 'ORCA_POSIX_SHELL_STARTUP_COMMAND'

export function supportsPosixShellStartupCommand(shellPath: string): boolean {
  const shellName = pathWin32.basename(basename(shellPath)).toLowerCase()
  return shellName === 'bash' || shellName === 'zsh' || shellName === 'fish'
}

export function getBashStartupCommandPromptBlock(): string {
  return `if [[ \${${POSIX_SHELL_STARTUP_COMMAND_ENV}+present} == present ]]; then
  __epsilonkit_remove_startup_command_prompt_hook() {
    local __epsilonkit_item
    local -a __epsilonkit_remaining=()
    if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
      for __epsilonkit_item in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
        [[ "$__epsilonkit_item" == "__epsilonkit_run_startup_command" ]] || __epsilonkit_remaining+=("$__epsilonkit_item")
      done
      PROMPT_COMMAND=("\${__epsilonkit_remaining[@]+"\${__epsilonkit_remaining[@]}"}")
    else
      for __epsilonkit_item in "\${__epsilonkit_prompt_command_suffix[@]+"\${__epsilonkit_prompt_command_suffix[@]}"}"; do
        [[ "$__epsilonkit_item" == "__epsilonkit_run_startup_command" ]] || __epsilonkit_remaining+=("$__epsilonkit_item")
      done
      __epsilonkit_prompt_command_suffix=("\${__epsilonkit_remaining[@]+"\${__epsilonkit_remaining[@]}"}")
    fi
  }
  __epsilonkit_run_startup_command() {
    __epsilonkit_in_startup_command=1
    local __epsilonkit_command="$${POSIX_SHELL_STARTUP_COMMAND_ENV}" __epsilonkit_status
    unset ${POSIX_SHELL_STARTUP_COMMAND_ENV}
    __epsilonkit_remove_startup_command_prompt_hook
    unset -f __epsilonkit_remove_startup_command_prompt_hook
    builtin history -s "$__epsilonkit_command" 2>/dev/null || true
    builtin printf '%s\n' "$__epsilonkit_command"
    __epsilonkit_in_command=1
    builtin printf "\\033]133;C\\007"
    eval "$__epsilonkit_command"
    __epsilonkit_status=$?
    builtin printf "\\033]133;D;%s\\007" "$__epsilonkit_status"
    unset -f __epsilonkit_run_startup_command
    # Why last: functrace runs DEBUG before every statement here, and only the flag keeps it from emitting C.
    unset __epsilonkit_in_command __epsilonkit_in_startup_command
  }
  __epsilonkit_append_prompt_command "__epsilonkit_run_startup_command"
fi`
}
