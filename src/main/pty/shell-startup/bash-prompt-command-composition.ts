export const BASH_PROMPT_COMMAND_COMPOSITION_BLOCK = `# Finish bash-preexec's deferred install now; composing PROMPT_COMMAND would strand its install string.
# Not under function tracing: there EpsilonKit's chained DEBUG trap fires preexec during prompt hooks, pairing the wrong command.
# Not for a multi-element PROMPT_COMMAND before bash 5.1: the install rewrites only element 0, so preexec reports the later elements.
if [[ -n "\${__bp_install_string:-}" && -z "\${__bp_enable_subshells:-}" && ! -o functrace && "\${PROMPT_COMMAND[*]:-}" == *"$__bp_install_string"* ]] &&
  ! shopt -q extdebug &&
  { [[ "\${!PROMPT_COMMAND[*]}" == 0 ]] || (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); }; then
  # Its recursion guards skip the install's precmd run (the first prompt runs it) and keep this rcfile out of preexec.
  __bp_inside_precmd=1 __bp_inside_preexec=1
  eval "$__bp_install_string"
  __bp_preexec_interactive_mode=""
  __bp_inside_precmd=0 __bp_inside_preexec=0
fi
__epsilonkit_normalize_prompt_command_part() {
  local __epsilonkit_value="$1" __epsilonkit_output_name="$2" __epsilonkit_character __epsilonkit_chunk
  local __epsilonkit_value_length=\${#1} __epsilonkit_suffix_length=0 __epsilonkit_backslash_length=0
  local __epsilonkit_output_length __epsilonkit_scan_start
  while (( __epsilonkit_value_length - __epsilonkit_suffix_length >= 1024 )); do
    __epsilonkit_scan_start=$(( __epsilonkit_value_length - __epsilonkit_suffix_length - 1024 ))
    __epsilonkit_chunk="\${__epsilonkit_value:__epsilonkit_scan_start:1024}"
    case "$__epsilonkit_chunk" in
      *[!$' \\t\\n;']*) break ;;
      *) __epsilonkit_suffix_length=$(( __epsilonkit_suffix_length + 1024 )) ;;
    esac
  done
  while (( __epsilonkit_suffix_length < __epsilonkit_value_length )); do
    __epsilonkit_character="\${__epsilonkit_value: -__epsilonkit_suffix_length - 1:1}"
    case "$__epsilonkit_character" in
      ' '|$'\\t'|$'\\n'|';') __epsilonkit_suffix_length=$(( __epsilonkit_suffix_length + 1 )) ;;
      *) break ;;
    esac
  done
  __epsilonkit_output_length=$(( \${#__epsilonkit_value} - __epsilonkit_suffix_length ))
  while (( __epsilonkit_output_length - __epsilonkit_backslash_length >= 1024 )); do
    __epsilonkit_scan_start=$(( __epsilonkit_output_length - __epsilonkit_backslash_length - 1024 ))
    __epsilonkit_chunk="\${__epsilonkit_value:__epsilonkit_scan_start:1024}"
    case "$__epsilonkit_chunk" in
      *[!\\\\]*) break ;;
      *) __epsilonkit_backslash_length=$(( __epsilonkit_backslash_length + 1024 )) ;;
    esac
  done
  while (( __epsilonkit_backslash_length < __epsilonkit_output_length )); do
    __epsilonkit_character="\${__epsilonkit_value:__epsilonkit_output_length - __epsilonkit_backslash_length - 1:1}"
    [[ "$__epsilonkit_character" == '\\' ]] || break
    __epsilonkit_backslash_length=$(( __epsilonkit_backslash_length + 1 ))
  done
  # Preserve the first separator when an odd backslash run escapes it.
  if (( __epsilonkit_suffix_length > 0 && __epsilonkit_backslash_length % 2 == 1 )); then
    __epsilonkit_suffix_length=$(( __epsilonkit_suffix_length - 1 ))
    __epsilonkit_backslash_length=0
  fi
  __epsilonkit_output_length=$(( \${#__epsilonkit_value} - __epsilonkit_suffix_length ))
  __epsilonkit_value="\${__epsilonkit_value:0:__epsilonkit_output_length}"
  # Bash 4.4-5.0 scalar prompt evaluation preserves an odd terminal backslash.
  if (( __epsilonkit_suffix_length == 0 && ((BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4) || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] == 0)) && __epsilonkit_backslash_length % 2 == 1 )); then
    __epsilonkit_value="$__epsilonkit_value\\\\"
  fi
  printf -v "$__epsilonkit_output_name" '%s' "$__epsilonkit_value"
}
__epsilonkit_restore_prompt_status() {
  return "$1"
}
__epsilonkit_update_user_debug_trap() {
  local __epsilonkit_debug_trap_spec="$1" __epsilonkit_unchanged_debug_trap_spec="$2"
  local __epsilonkit_debug_trap_command
  [[ "$__epsilonkit_debug_trap_spec" != "$__epsilonkit_unchanged_debug_trap_spec" ]] || return 0
  [[ "$__epsilonkit_debug_trap_spec" != "trap -- '__epsilonkit_osc133_preexec' DEBUG" ]] || return 0
  if [[ -z "$__epsilonkit_debug_trap_spec" ]]; then
    __epsilonkit_user_debug_trap=""
    unset __epsilonkit_chained_debug_trap
    return 0
  fi
  __epsilonkit_debug_trap_command="\${__epsilonkit_debug_trap_spec#trap -- }"
  __epsilonkit_debug_trap_command="\${__epsilonkit_debug_trap_command% DEBUG}"
  eval "__epsilonkit_user_debug_trap=$__epsilonkit_debug_trap_command"
  unset __epsilonkit_chained_debug_trap
}
__epsilonkit_run_user_debug_trap() {
  if [[ -n "\${__epsilonkit_user_debug_trap:-}" ]]; then
    eval "$__epsilonkit_user_debug_trap" || true
  fi
}
__epsilonkit_adopt_outer_debug_trap() {
  local __epsilonkit_debug_trap_spec="\${__epsilonkit_outer_debug_trap_spec:-}"
  unset __epsilonkit_outer_debug_trap_spec
  __epsilonkit_update_user_debug_trap "$__epsilonkit_debug_trap_spec" "trap -- '__epsilonkit_osc133_preexec' DEBUG"
}
__epsilonkit_run_prompt_command_array() {
  local __epsilonkit_exit_code="\${__epsilonkit_prompt_status:-$?}" __epsilonkit_prompt_part __epsilonkit_prompt_index __epsilonkit_user_count
  local __epsilonkit_suffix_part
  local __epsilonkit_final_prompt_command
  local __epsilonkit_in_prompt_dispatch=1 __epsilonkit_dispatching_user_prompt_command=""
  unset __epsilonkit_prompt_status
  __epsilonkit_adopt_outer_debug_trap
  trap '__epsilonkit_osc133_preexec' DEBUG
  for __epsilonkit_prompt_part in "\${__epsilonkit_prompt_command_prefix[@]+"\${__epsilonkit_prompt_command_prefix[@]}"}"; do
    if (( __epsilonkit_exit_code == 0 )); then
      eval "$__epsilonkit_prompt_part"
    else
      __epsilonkit_restore_prompt_status "$__epsilonkit_exit_code" || eval "$__epsilonkit_prompt_part"
    fi
  done
  __epsilonkit_user_count=0
  for __epsilonkit_prompt_part in "\${__epsilonkit_prompt_command_array[@]+"\${__epsilonkit_prompt_command_array[@]}"}"; do
    __epsilonkit_user_count=$(( __epsilonkit_user_count + 1 ))
  done
  for (( __epsilonkit_prompt_index = 0; __epsilonkit_prompt_index + 1 < __epsilonkit_user_count; __epsilonkit_prompt_index++ )); do
    __epsilonkit_prompt_part="\${__epsilonkit_prompt_command_array[__epsilonkit_prompt_index]}"
    __epsilonkit_dispatching_user_prompt_command=1
    if (( __epsilonkit_exit_code == 0 )); then
      eval "$__epsilonkit_prompt_part"
    else
      __epsilonkit_restore_prompt_status "$__epsilonkit_exit_code" || eval "$__epsilonkit_prompt_part"
    fi
    __epsilonkit_dispatching_user_prompt_command=""
  done
  if (( __epsilonkit_user_count > 0 )); then
    __epsilonkit_prompt_part="\${__epsilonkit_prompt_command_array[__epsilonkit_user_count - 1]}"
    # Why: keep the final user hook and EpsilonKit suffixes in one status-preserving eval.
    __epsilonkit_final_prompt_command='eval "$__epsilonkit_prompt_part"'
    for __epsilonkit_suffix_part in "\${__epsilonkit_prompt_command_suffix[@]+"\${__epsilonkit_prompt_command_suffix[@]}"}"; do
      __epsilonkit_final_prompt_command+=$'\\n'"$__epsilonkit_suffix_part"
    done
    __epsilonkit_dispatching_user_prompt_command=1
    if (( __epsilonkit_exit_code == 0 )); then
      eval "$__epsilonkit_final_prompt_command"
    else
      __epsilonkit_restore_prompt_status "$__epsilonkit_exit_code" || eval "$__epsilonkit_final_prompt_command"
    fi
    __epsilonkit_dispatching_user_prompt_command=""
  else
    for __epsilonkit_prompt_part in "\${__epsilonkit_prompt_command_suffix[@]+"\${__epsilonkit_prompt_command_suffix[@]}"}"; do
      if (( __epsilonkit_exit_code == 0 )); then
        eval "$__epsilonkit_prompt_part"
      else
        __epsilonkit_restore_prompt_status "$__epsilonkit_exit_code" || eval "$__epsilonkit_prompt_part"
      fi
    done
  fi
  return "$__epsilonkit_exit_code"
}
__epsilonkit_finish_legacy_prompt_dispatch() {
  local __epsilonkit_suffix_part
  if [[ -n "\${__epsilonkit_in_prompt_command:-}" ]]; then
    for __epsilonkit_suffix_part in "\${__epsilonkit_prompt_command_suffix[@]+"\${__epsilonkit_prompt_command_suffix[@]}"}"; do
      eval "$__epsilonkit_suffix_part"
    done
  fi
}
__epsilonkit_normalize_prompt_command() {
  [[ -z "\${__epsilonkit_prompt_command_normalized:-}" ]] || return 0
  local __epsilonkit_prompt_part
  local -a __epsilonkit_normalized=()
  for __epsilonkit_prompt_part in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
    __epsilonkit_normalize_prompt_command_part "$__epsilonkit_prompt_part" __epsilonkit_prompt_part
    [[ -n "$__epsilonkit_prompt_part" ]] && __epsilonkit_normalized+=("$__epsilonkit_prompt_part")
  done
  __epsilonkit_prompt_command_normalized=1
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("\${__epsilonkit_normalized[@]+"\${__epsilonkit_normalized[@]}"}")
  else
    __epsilonkit_prompt_command_array=("\${__epsilonkit_normalized[@]+"\${__epsilonkit_normalized[@]}"}")
    __epsilonkit_prompt_command_prefix=()
    __epsilonkit_prompt_command_suffix=()
    unset PROMPT_COMMAND
    # Why: PID scope distinguishes legacy prompt dispatch from ordinary user command text.
    __epsilonkit_prompt_status_variable="__epsilonkit_prompt_status_$$"
    __epsilonkit_prompt_status_capture_command="$__epsilonkit_prompt_status_variable=\\$?"
    __epsilonkit_prompt_status_value="\\\${$__epsilonkit_prompt_status_variable}"
    # Why: a changed DEBUG trap misses the capture command, and bash <= 4.3 reverts traps set in functions.
    PROMPT_COMMAND="$__epsilonkit_prompt_status_capture_command; __epsilonkit_in_legacy_prompt_wrapper=1; __epsilonkit_prompt_status=$__epsilonkit_prompt_status_value"'; __epsilonkit_prompt_had_functrace=""; if [[ -o functrace ]]; then __epsilonkit_prompt_had_functrace=1; set +T; fi; __epsilonkit_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__epsilonkit_prompt_had_functrace" ]] || set -T; unset __epsilonkit_prompt_had_functrace; __epsilonkit_run_prompt_command_array; __epsilonkit_finish_legacy_prompt_dispatch; trap __epsilonkit_osc133_preexec DEBUG; unset __epsilonkit_in_legacy_prompt_wrapper'
  fi
}
__epsilonkit_prepend_prompt_command() {
  local command="$1"
  __epsilonkit_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("$command" "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}")
  else
    __epsilonkit_prompt_command_prefix=("$command" "\${__epsilonkit_prompt_command_prefix[@]+"\${__epsilonkit_prompt_command_prefix[@]}"}")
  fi
}
__epsilonkit_append_prompt_command() {
  local command="$1"
  __epsilonkit_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND+=("$command")
  else
    __epsilonkit_prompt_command_suffix+=("$command")
  fi
}`
