#!/bin/sh
# Usage: ./install.sh [--pt]   |   ./install.sh off [--pt]
set -eu
cd "$(dirname "$0")"
action=on; rule=rule.md; name=automatic-effort.md
for arg in "$@"; do
  case "$arg" in
    off) action=off ;;
    on) action=on ;;
    --pt) rule=regra.md; name=esforco-automatico.md ;;
    *) echo "Usage: ./install.sh [on|off] [--pt]" >&2; exit 2 ;;
  esac
done
plugin="$HOME/.config/opencode/plugins/auto-effort"
gemini="$HOME/.gemini/config/rules/$name"

put() {
  [ -d "$(dirname "$2")" ] || return 0
  if [ ! -e "$2" ]; then cp "$rule" "$2"; echo "[ok] $1: rule installed"
  elif cmp -s "$rule" "$2"; then echo "[ok] $1: rule already installed"
  else echo "[skipped] $1: $2 already exists. Paste $rule at the end if you want it."; fi
}
take() {
  [ -e "$2" ] || return 0
  if cmp -s "$rule" "$2"; then rm "$2"; echo "[ok] $1: rule removed"
  else echo "[skipped] $1: $2 has other text in it. Remove that part by hand."; fi
}

if [ "$action" = on ]; then
  mkdir -p "$plugin"; cp index.ts "$plugin/index.ts"; rm -f "$plugin/OFF" "$plugin/DESLIGADO"
  echo "[ok] OpenCode: plugin installed and on"
  put "Claude Code" "$HOME/.claude/CLAUDE.md"
  put "Codex" "$HOME/.codex/AGENTS.md"
  if [ -d "$HOME/.gemini" ]; then
    mkdir -p "$(dirname "$gemini")"
    { printf -- '---\ntrigger: always_on\n---\n\n'; cat "$rule"; } > "$gemini"
    echo "[ok] Antigravity: rule installed"
  fi
  echo "Restart the programs and start a new conversation."
else
  if [ -d "$plugin" ]; then echo "Delete this file to turn it back on." > "$plugin/OFF"; echo "[ok] OpenCode: turned off"; fi
  take "Claude Code" "$HOME/.claude/CLAUDE.md"
  take "Codex" "$HOME/.codex/AGENTS.md"
  if [ -e "$gemini" ]; then rm "$gemini"; echo "[ok] Antigravity: rule removed"; fi
fi
