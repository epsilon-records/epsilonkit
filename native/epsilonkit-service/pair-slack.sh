#!/bin/bash
# Keep tokens out of arguments, dotfiles and shell history.
set +x
set -euo pipefail
[[ -t 0 && -t 1 ]] || { echo "Use a private interactive terminal."; exit 1; }
service=${1:-/Applications/EpsilonKit.app/Contents/MacOS/epsilonkit-service}
[[ "$service" == /* && -x "$service" ]] || { echo "Select a trusted absolute service path."; exit 1; }
unset EK_SLACK_CHANNEL EK_SLACK_THREAD
read -r -p "Slack workspace ID (T…): " EK_SLACK_TEAM
read -r -p "Slack app ID (A…): " EK_SLACK_APP
read -r -p "Authorized owner's user ID (U…): " EK_SLACK_OWNER
read -r -p "Destination channel ID or leave blank for owner's DM: " channel
if [[ -n "$channel" ]]; then
  read -r -p "Channel members will see questions. Type the channel ID again to confirm: " check
  [[ "$channel" == "$check" ]] || exit 1
  export EK_SLACK_CHANNEL="$channel"
  read -r -p "Parent message timestamp or blank for a new message: " parent
  if [[ -n "$parent" ]]; then export EK_SLACK_THREAD="$parent"; fi
fi
read -rs -p "App token: " SLACK_APP_TOKEN; echo
read -rs -p "Bot token: " SLACK_BOT_TOKEN; echo
export EK_SLACK_TEAM EK_SLACK_APP EK_SLACK_OWNER SLACK_APP_TOKEN SLACK_BOT_TOKEN
exec "$service" slack
