#!/bin/bash

# Ensure UTF-8 encoding for special characters (blocks, symbols). Force a UTF-8
# locale only if one actually exists — older macOS lacks C.UTF-8, and exporting an
# unknown locale makes CLI tools warn and fall back to C (which garbles the glyphs).
if locale -a 2>/dev/null | grep -qi '^C\.UTF-8$'; then
    export LC_ALL=C.UTF-8 LANG=C.UTF-8
elif locale -a 2>/dev/null | grep -qi '^en_US\.UTF-8$'; then
    export LC_ALL=en_US.UTF-8 LANG=en_US.UTF-8
fi

# Resolve our own install location so the script works no matter where it lives
# ($HOME/.claude by default, or a custom dir via --claude-dir / $CLAUDE_CONFIG_DIR).
_SELF="${BASH_SOURCE[0]}"
_SCRIPT_DIR="$(cd "$(dirname "$_SELF")" >/dev/null 2>&1 && pwd)"
CLAUDE_DIR="$(dirname "$_SCRIPT_DIR")"

# Read standard input (JSON data)
json_input=$(cat)

# --- 0. Portability helpers (work on both macOS/BSD and Linux/GNU) ---
# BSD `date` uses `-r <epoch>`; GNU `date` uses `-d @<epoch>`. Detect once.
# `date -r 0` succeeds on BSD (epoch 0) but fails on GNU (treats 0 as a file).
if date -r 0 >/dev/null 2>&1; then
    _DATE_FLAVOR="bsd"
else
    _DATE_FLAVOR="gnu"
fi
fmt_epoch() { # <epoch> <+format>
    if [ "$_DATE_FLAVOR" = "bsd" ]; then
        date -r "$1" "$2" 2>/dev/null
    else
        date -d "@$1" "$2" 2>/dev/null
    fi
}
# Portable SHA helper: macOS ships `shasum`, many Linux distros ship `sha1sum`.
if command -v shasum >/dev/null 2>&1; then
    _sha() { shasum; }
else
    _sha() { sha1sum; }
fi

# --- 1. Parse JSON Data ---
# Extract values using jq with defaults for missing data
MODEL=$(echo "$json_input" | jq -r '.model.display_name // "Unknown"')
# Strip "(1M context)" suffix label from model display name
MODEL="${MODEL% (1M context)}"
VERSION=$(echo "$json_input" | jq -r '.version // "Unknown"')
DIR=$(echo "$json_input" | jq -r '.workspace.current_dir // "."')
PCT=$(echo "$json_input" | jq -r '.context_window.used_percentage // 0' | cut -d. -f1)
CTX_SIZE=$(echo "$json_input" | jq -r '.context_window.context_window_size // 0')
CTX_USED=$(echo "$json_input" | jq -r '
  (.context_window.current_usage.input_tokens // 0)
  + (.context_window.current_usage.cache_creation_input_tokens // 0)
  + (.context_window.current_usage.cache_read_input_tokens // 0)
')
DURATION_MS=$(echo "$json_input" | jq -r '.cost.total_api_duration_ms // 0')
RATE_5H=$(echo "$json_input" | jq -r '.rate_limits.five_hour.used_percentage // empty')
RATE_5H_RESET=$(echo "$json_input" | jq -r '.rate_limits.five_hour.resets_at // empty')
RATE_WEEKLY=$(echo "$json_input" | jq -r '.rate_limits.seven_day.used_percentage // empty')
RATE_WEEKLY_RESET=$(echo "$json_input" | jq -r '.rate_limits.seven_day.resets_at // empty')

# Format tokens to K (rounded)
format_k() {
  local tokens=$1
  if [ "$tokens" -ge 1000 ]; then
    echo "$(( (tokens + 500) / 1000 ))k"
  else
    echo "${tokens}"
  fi
}

# Ensure PCT is numeric to avoid arithmetic errors
if ! [[ "$PCT" =~ ^[0-9]+$ ]]; then
    PCT=0
fi

# --- 2. Styles & Colors ---
RESET='\033[0m'
BOLD='\033[1m'

# Colors
CYAN='\033[36m'
GREEN='\033[32m'
YELLOW='\033[33m'
RED='\033[31m'
WHITE='\033[97m'
MAGENTA='\033[35m'
BG_ACCENT='\033[100m' # Dark Gray/Bright Black background

# --- 3. Logic: Context Window Progress Bar ---
# Determine color based on usage percentage
if [ "$PCT" -ge 90 ]; then
    BAR_COLOR="$RED"
elif [ "$PCT" -ge 70 ]; then
    BAR_COLOR="$YELLOW"
else
    BAR_COLOR="$GREEN"
fi

# Calculate bar length (max 5 blocks; each block = 20%)
FILLED=$((PCT / 20))
[ "$FILLED" -gt 5 ] && FILLED=5
EMPTY=$((5 - FILLED))

# Create the visual bar using string slicing
FULL_BLOCKS="█████"
EMPTY_BLOCKS="░░░░░"
BAR_VISUAL="${FULL_BLOCKS:0:FILLED}${EMPTY_BLOCKS:0:EMPTY}"

# --- 3b. Logic: 5-Hour Rate Limit Progress Bar ---
RATE_DISPLAY=""
if [ -n "$RATE_5H" ]; then
    RATE_5H_INT=$(printf '%.0f' "$RATE_5H")
    if [ "$RATE_5H_INT" -ge 90 ]; then
        RATE_COLOR="$RED"
    elif [ "$RATE_5H_INT" -ge 70 ]; then
        RATE_COLOR="$YELLOW"
    else
        RATE_COLOR="$GREEN"
    fi
    # Build progress bar (same style as context window)
    RATE_FILLED=$((RATE_5H_INT / 20))
    [ "$RATE_FILLED" -gt 5 ] && RATE_FILLED=5
    RATE_EMPTY=$((5 - RATE_FILLED))
    RATE_BAR="${FULL_BLOCKS:0:RATE_FILLED}${EMPTY_BLOCKS:0:RATE_EMPTY}"
    # Format reset time as clock (e.g. 1pm). %I is zero-padded on all platforms;
    # strip the leading zero manually so we get "1pm" not "01pm" (GNU's %-I is
    # not portable to BSD/macOS).
    RESET_TIME=""
    if [ -n "$RATE_5H_RESET" ]; then
        _h=$(fmt_epoch "${RATE_5H_RESET}" '+%I%p')
        _h="${_h#0}"
        [ -n "$_h" ] && RESET_TIME=" ($(echo "$_h" | tr '[:upper:]' '[:lower:]'))"
    fi
    RATE_DISPLAY=" · ${RATE_COLOR}${RATE_BAR}${RESET} ${RATE_5H_INT}%${RESET_TIME}"
fi

# --- 3c. Logic: Weekly Rate Limit Progress Bar ---
WEEKLY_DISPLAY=""
if [ -n "$RATE_WEEKLY" ]; then
    RATE_WEEKLY_INT=$(printf '%.0f' "$RATE_WEEKLY")
    if [ "$RATE_WEEKLY_INT" -ge 90 ]; then
        WEEKLY_COLOR="$RED"
    elif [ "$RATE_WEEKLY_INT" -ge 70 ]; then
        WEEKLY_COLOR="$YELLOW"
    else
        WEEKLY_COLOR="$GREEN"
    fi
    # Build progress bar (same style as context window)
    WEEKLY_FILLED=$((RATE_WEEKLY_INT / 20))
    [ "$WEEKLY_FILLED" -gt 5 ] && WEEKLY_FILLED=5
    WEEKLY_EMPTY=$((5 - WEEKLY_FILLED))
    WEEKLY_BAR="${FULL_BLOCKS:0:WEEKLY_FILLED}${EMPTY_BLOCKS:0:WEEKLY_EMPTY}"
    # Format reset time as weekday (e.g. mon). %a is portable across BSD and GNU.
    WEEKLY_RESET_TIME=""
    if [ -n "$RATE_WEEKLY_RESET" ]; then
        _w=$(fmt_epoch "${RATE_WEEKLY_RESET}" '+%a')
        [ -n "$_w" ] && WEEKLY_RESET_TIME=" ($(echo "$_w" | tr '[:upper:]' '[:lower:]'))"
    fi
    WEEKLY_DISPLAY=" · ${WEEKLY_COLOR}${WEEKLY_BAR}${RESET} ${RATE_WEEKLY_INT}%${WEEKLY_RESET_TIME}"
fi

# --- 4. Logic: Time ---
# Convert milliseconds to H:M:S
HOURS=$((DURATION_MS / 3600000))
MINS=$(((DURATION_MS % 3600000) / 60000))
SECS=$(((DURATION_MS % 60000) / 1000))

# --- 5. Logic: Git Status ---
BRANCH=""
# Only get branch name if inside a git repository
if git rev-parse --git-dir > /dev/null 2>&1; then
    BRANCH="$(git branch --show-current 2>/dev/null)"
fi

# --- 5b. Logic: PR status (read cache only; refresh detached — never blocks the line) ---
# stdin JSON carries no PR info, so we resolve it via gh in a background process and
# only ever READ a local cache here. The writer is scripts/update-pr-cache.sh.
PR_DISPLAY=""
if [ -n "$BRANCH" ]; then
    TOPLEVEL="$(git rev-parse --show-toplevel 2>/dev/null)"
    if [ -n "$TOPLEVEL" ]; then
        PR_CACHE_DIR="$CLAUDE_DIR/.cache/pr"
        CACHE_KEY=$(printf '%s::%s' "$TOPLEVEL" "$BRANCH" | _sha | cut -c1-16)
        CACHE_FILE="${PR_CACHE_DIR}/${CACHE_KEY}.json"
        NOW_TS=$(date +%s)

        # Is the cache missing or older than the 60s TTL?
        REFRESH=1
        if [ -f "$CACHE_FILE" ]; then
            FETCHED=$(jq -r '.fetched_at // 0' "$CACHE_FILE" 2>/dev/null)
            [[ "$FETCHED" =~ ^[0-9]+$ ]] || FETCHED=0
            [ $((NOW_TS - FETCHED)) -lt 60 ] && REFRESH=0
        fi

        # Fire a fully detached refresh, de-duped to once per 30s via a lock file's mtime.
        if [ "$REFRESH" -eq 1 ]; then
            mkdir -p "$PR_CACHE_DIR" 2>/dev/null
            LOCK_FILE="${CACHE_FILE}.lock"
            if [ -z "$(find "$LOCK_FILE" -mmin -0.5 2>/dev/null)" ]; then
                : > "$LOCK_FILE" 2>/dev/null
                ( "$CLAUDE_DIR/scripts/update-pr-cache.sh" "$TOPLEVEL" "$BRANCH" "$CACHE_FILE" >/dev/null 2>&1 & )
            fi
        fi

        # Render whatever the cache currently holds (slightly stale is fine).
        if [ -f "$CACHE_FILE" ]; then
            PR_NUM=$(jq -r '.pr.number // empty' "$CACHE_FILE" 2>/dev/null)
            if [ -n "$PR_NUM" ]; then
                PR_URL=$(jq -r '.pr.url // empty' "$CACHE_FILE" 2>/dev/null)
                PR_STATE=$(jq -r '.pr.state // empty' "$CACHE_FILE" 2>/dev/null)
                case "$PR_STATE" in
                    OPEN)   PR_SC="$GREEN" ;;
                    MERGED) PR_SC="$MAGENTA" ;;
                    CLOSED) PR_SC="$RED" ;;
                    *)      PR_SC="$WHITE" ;;
                esac
                # Full URL on its own (third) line — terminals that auto-detect links make
                # it clickable; otherwise it stays copy-pasteable. The leading \n adds the
                # line only when a PR exists, so no-PR repos keep the usual 2-line layout.
                PR_DISPLAY="\n  ${CYAN}↳ ${PR_URL}${RESET} ${PR_SC}${PR_STATE}${RESET}"
            fi
        fi
    fi
fi

# --- 6. Final Output ---
# Construct the Model Badge
MODEL_BADGE="${BG_ACCENT}${WHITE}${BOLD} ${MODEL} ${RESET}"

# Print the formatted status line (2 lines)
# Line 1: [Badge] · [Bar] % · [5H] · [Weekly]
# Line 2:  Dir   Branch · vVersion   (Nerd Font icons: nf-fa-folder + nf-pl-branch)
USED_K=$(format_k "$CTX_USED")
TOTAL_K=$(format_k "$CTX_SIZE")
echo -e "${MODEL_BADGE} · ${BAR_COLOR}${BAR_VISUAL}${RESET} ${PCT}% (${USED_K}/${TOTAL_K})${RATE_DISPLAY}${WEEKLY_DISPLAY}\n⌂ ${DIR##*/}${RESET}  ${CYAN} ${BRANCH}${RESET} · v${VERSION}${PR_DISPLAY}"
