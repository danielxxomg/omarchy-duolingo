#!/bin/bash
# Show a notification from the plugin.
#
# Usage: notify.sh <icon> <replace-id> <title> <body> [<practice> <later> <skip>]
#
# The last three are button labels. Prints the notification id when the shell
# gives one. Exits 10 without sending anything when Do Not Disturb is on.

icon=$1 replace_id=$2 title=$3 body=$4

if [[ $(omarchy-shell notifications isDnd 2>/dev/null) == on ]]; then
  exit 10
fi

actions=()
if (($# >= 7)); then
  run=(omarchy-shell user.duolingo run)
  actions=(--action "$5" "${run[@]}" practice --action "$6" "${run[@]}" later --action "$7" "${run[@]}" skip)
fi

omarchy-notification-send --app-name Duolingo -u normal -i "$icon" -t 30000 -r "$replace_id" -p \
  --body-text "$body" "$title" "${actions[@]}" 2>/dev/null && exit 0

# Shells that do not know these options: the same message, without buttons.
exec notify-send -a Duolingo -u normal -i "$icon" -h string:x-canonical-private-synchronous:duolingo -- "$title" "$body"
