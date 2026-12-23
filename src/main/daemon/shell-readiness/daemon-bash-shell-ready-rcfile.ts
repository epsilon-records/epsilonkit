import { BASH_CWD_REPORT_BLOCK } from '../../pty/shell-startup/shell-cwd-report'
import { getPosixOmpShellWrapper } from '../../pty/shell-startup/omp-shell-wrapper'
import { ORCA_CLI_POSIX_PATH_RESTORE } from '../../../shared/shell/launch/eki-cli-shell-path'
import { MANAGED_DATA_ACCOUNT_POSIX_RESTORE } from '../../../shared/shell/launch/agents/managed-data-account-shell'
import { getPosixCodexShellLaunchPreflight } from '../../../shared/shell/launch/agents/codex-shell-function'
import { getPosixClaudeShellFunction } from '../../../shared/shell/launch/agents/claude-shell-function'
import { BASH_PROMPT_COMMAND_COMPOSITION_BLOCK } from '../../pty/shell-startup/bash-prompt-command-composition'
import {
  BASH_FEATURE_CHANNEL_BLOCK,
  SHELL_STARTUP_IDENTITY_MARKER_BLOCK
} from '../../pty/shell-startup/shell-templates'

export function getDaemonBashShellReadyRcfileContent(): string {
  return `# EpsilonKit daemon bash shell-ready wrapper
${BASH_FEATURE_CHANNEL_BLOCK}
${SHELL_STARTUP_IDENTITY_MARKER_BLOCK}
# Consume the feature channel before profiles so child processes cannot inherit the selection.
__epsilonkit_ready_marker=""
__epsilonkit_want_markers=""
__epsilonkit_has_feature ready && __epsilonkit_ready_marker=1
__epsilonkit_has_feature markers && __epsilonkit_want_markers=1
unset _epsilonkit_shell_features
unset -f __epsilonkit_has_feature
# A system bashrc may already run ble.sh; it never exports this state, so exported copies are inherited.
for __epsilonkit_ble_var in _ble_attached _ble_decode_bind_state; do
  [[ -n "\${!__epsilonkit_ble_var+set}" ]] || continue
  case "$(declare -p "$__epsilonkit_ble_var" 2>/dev/null)" in "declare -x"*) unset "$__epsilonkit_ble_var" ;; esac
done
unset __epsilonkit_ble_var
[[ -f /etc/profile ]] && source /etc/profile
if [[ -f "$HOME/.bash_profile" ]]; then
  source "$HOME/.bash_profile"
elif [[ -f "$HOME/.bash_login" ]]; then
  source "$HOME/.bash_login"
elif [[ -f "$HOME/.profile" ]]; then
  source "$HOME/.profile"
fi
# Force bracketed paste on older readline so multiline startup prompts remain one literal paste.
[[ $- == *i* ]] && bind 'set enable-bracketed-paste on' 2>/dev/null
__epsilonkit_restore_agent_teams_path() {
  [[ -n "\${ORCA_AGENT_TEAMS_SHIM_DIR:-}" ]] || return 0
  case "$PATH" in
    "\${ORCA_AGENT_TEAMS_SHIM_DIR}"|"\${ORCA_AGENT_TEAMS_SHIM_DIR}:"*) return 0 ;;
  esac
  export PATH="\${ORCA_AGENT_TEAMS_SHIM_DIR}:$PATH"
}
__epsilonkit_restore_agent_teams_path
${ORCA_CLI_POSIX_PATH_RESTORE}
# Restore the managed OpenCode config after user profiles may have replaced it.
[[ -n "\${ORCA_OPENCODE_CONFIG_DIR:-}" ]] && export OPENCODE_CONFIG_DIR="\${ORCA_OPENCODE_CONFIG_DIR}"
${MANAGED_DATA_ACCOUNT_POSIX_RESTORE}
[[ -n "\${ORCA_MIMOCODE_CONFIG_DIR:-}" ]] && export MIMOCODE_CONFIG_DIR="\${ORCA_MIMOCODE_CONFIG_DIR}"
${getPosixOmpShellWrapper()}
# Preserve the managed CODEX_HOME after user profiles.
[[ -n "\${ORCA_CODEX_HOME:-}" ]] && export CODEX_HOME="\${ORCA_CODEX_HOME}"
${getPosixCodexShellLaunchPreflight() + getPosixClaudeShellFunction()}
if [[ -n "$__epsilonkit_want_markers" || -n "$__epsilonkit_ready_marker" ]]; then
${BASH_CWD_REPORT_BLOCK}
# OSC 133 C/D clears stale agent status when a CLI exits without a stop hook.
__epsilonkit_initializing_wrapper=1
__epsilonkit_osc133_precmd() {
  local exit_code=$?
  __epsilonkit_in_prompt_command=1
  if [[ -n "\${__epsilonkit_restore_ready_ps1:-}" ]]; then
    PS1="\${PS1%'\\[\\e]777;epsilonkit-shell-ready\\a\\]'}"
    unset __epsilonkit_restore_ready_ps1
  fi
  __epsilonkit_osc133_cwd_report
  if [[ -n "\${__epsilonkit_in_command:-}" ]]; then
    printf "\\033]133;D;%s\\007" "$exit_code"
    unset __epsilonkit_in_command
  fi
  printf "\\033]133;A\\007"
  return "$exit_code"
}
__epsilonkit_osc133_preexec() {
  if [[ -n "\${__epsilonkit_prompt_status_capture_command:-}" && "$BASH_COMMAND" == "$__epsilonkit_prompt_status_capture_command" ]]; then
    unset __epsilonkit_initial_prompt
    __epsilonkit_in_legacy_prompt_wrapper=1
    return 0
  fi
  if [[ -n "\${__epsilonkit_initializing_wrapper:-}\${__epsilonkit_in_debug_capture:-}\${__epsilonkit_initial_prompt:-}\${__epsilonkit_in_prompt_dispatch:-}\${__epsilonkit_in_legacy_prompt_wrapper:-}\${__epsilonkit_in_prompt_command:-}" ]]; then
    [[ -z "\${__epsilonkit_initializing_wrapper:-}\${__epsilonkit_in_debug_capture:-}" ]] || return 0
    if [[ -n "\${__epsilonkit_initial_prompt:-}" && "$BASH_COMMAND" == "__epsilonkit_osc133_precmd" ]]; then
      unset __epsilonkit_initial_prompt; return 0
    fi
    if [[ -n "\${__epsilonkit_in_prompt_dispatch:-}" ]]; then
      [[ -n "\${__epsilonkit_dispatching_user_prompt_command:-}" ]] || return 0
      if [[ "\${FUNCNAME[1]:-}" == "__epsilonkit_run_prompt_command_array" ]]; then
        case "$BASH_COMMAND" in
          '(( __epsilonkit_exit_code == 0 ))'|'__epsilonkit_restore_prompt_status "$__epsilonkit_exit_code"'|'eval "$__epsilonkit_prompt_part"'|'eval "$__epsilonkit_final_prompt_command"'|__epsilonkit_dispatching_user_prompt_command=*|__epsilonkit_osc133_precmd|__epsilonkit_osc133_epilogue) return 0 ;;
        esac
      fi
    elif [[ "\${FUNCNAME[1]:-}" == "__epsilonkit_run_prompt_command_array" || "$BASH_COMMAND" == "__epsilonkit_run_prompt_command_array" ]]; then
      return 0
    fi
    [[ -z "\${__epsilonkit_in_legacy_prompt_wrapper:-}" || -n "\${__epsilonkit_dispatching_user_prompt_command:-}" ]] || return 0
    if [[ -n "\${__epsilonkit_in_prompt_command:-}" && "$BASH_COMMAND" == "__epsilonkit_in_debug_capture=1" ]]; then
      return 0
    fi
  fi
  case "\${FUNCNAME[1]:-}" in
    __epsilonkit_osc133_*|__epsilonkit_restore_prompt_status|__bp_*) return 0 ;;
  esac
  case "$BASH_COMMAND" in
    __epsilonkit_osc133_precmd|__epsilonkit_osc133_epilogue) return 0 ;;
    # The prefix is only special while bash-preexec prompt hooks run.
    __bp_*) [[ -n "\${__epsilonkit_in_prompt_command:-}" ]] && return 0 ;;
  esac
  __epsilonkit_run_user_debug_trap
  # Chain the framework trap captured before each prompt's lifecycle re-arm.
  if [[ -n "\${__epsilonkit_chained_debug_trap:-}" ]]; then
    eval "$__epsilonkit_chained_debug_trap" || true
  fi
  [[ -z "\${__epsilonkit_in_prompt_command:-}" ]] || return 0
  # Emit C once per foreground command, excluding prompt hooks and repeated chained-trap calls.
  [[ -z "\${__epsilonkit_in_command:-}" ]] || return 0
  # functrace subshells (e.g. PS0 $(...)) inherit this trap but cannot set __epsilonkit_in_command here.
  (( BASH_SUBSHELL == 0 )) || return 0
  printf "\\033]133;C\\007"
  __epsilonkit_in_command=1
}
# Adopt the latest user trap before reclaiming lifecycle ownership.
__epsilonkit_osc133_epilogue() {
  # functrace runs DEBUG inside the adoption helpers; keep the prompt flag set so they cannot emit C.
  __epsilonkit_adopt_outer_debug_trap
  unset __epsilonkit_in_prompt_command
  trap '__epsilonkit_osc133_preexec' DEBUG
  # Readline renders PS1 after entering raw mode; prompt hooks still run in cooked mode.
  if [[ -n "$__epsilonkit_ready_marker" ]]; then
    # Attached ble.sh (0.3+) discards Bash's own prompt output and owns the TTY, so print directly.
    if [[ -n "\${_ble_attached-}" ]]; then
      # Its first render runs this before the key decoder attaches; wait for a later prompt.
      if [[ "\${_ble_decode_bind_state:-none}" != none ]]; then
        printf "\\033]777;epsilonkit-shell-ready\\007"
        __epsilonkit_ready_marker=""
      fi
    else
      PS1="\${PS1-}"'\\[\\e]777;epsilonkit-shell-ready\\a\\]'
      __epsilonkit_restore_ready_ps1=1
      __epsilonkit_ready_marker=""
    fi
  fi
}
${BASH_PROMPT_COMMAND_COMPOSITION_BLOCK}
__epsilonkit_prepend_prompt_command "__epsilonkit_osc133_precmd"
__epsilonkit_append_prompt_command '__epsilonkit_in_debug_capture=1; __epsilonkit_prompt_had_functrace=""; if [[ -o functrace ]]; then __epsilonkit_prompt_had_functrace=1; set +T; fi; __epsilonkit_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__epsilonkit_prompt_had_functrace" ]] || set -T; unset __epsilonkit_prompt_had_functrace __epsilonkit_in_debug_capture'
__epsilonkit_append_prompt_command "__epsilonkit_osc133_epilogue"
__epsilonkit_had_functrace=""
[[ -o functrace ]] && __epsilonkit_had_functrace=1
set +T
__epsilonkit_debug_trap_spec="$(trap -p DEBUG)"
[[ -z "$__epsilonkit_had_functrace" ]] || set -T
if [[ -n "$__epsilonkit_debug_trap_spec" && "$__epsilonkit_debug_trap_spec" != "trap -- '__epsilonkit_osc133_preexec' DEBUG" ]]; then
  __epsilonkit_debug_trap_command="\${__epsilonkit_debug_trap_spec#trap -- }"
  __epsilonkit_debug_trap_command="\${__epsilonkit_debug_trap_command% DEBUG}"
  eval "__epsilonkit_user_debug_trap=$__epsilonkit_debug_trap_command"
fi
unset __epsilonkit_debug_trap_spec __epsilonkit_debug_trap_command __epsilonkit_had_functrace
unset -f __epsilonkit_normalize_prompt_command_part __epsilonkit_normalize_prompt_command __epsilonkit_prepend_prompt_command __epsilonkit_append_prompt_command
unset __epsilonkit_prompt_command_normalized
# Arm DEBUG after setup so rcfile commands cannot emit a fake lifecycle before the first prompt.
unset __epsilonkit_want_markers
__epsilonkit_initial_prompt=1
trap '__epsilonkit_osc133_preexec' DEBUG
unset __epsilonkit_initializing_wrapper
else
unset __epsilonkit_want_markers
fi
`
}
