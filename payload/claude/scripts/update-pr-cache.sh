#!/bin/bash
# Background PR-status cache updater for the statusline.
# MUST be invoked detached (e.g. `( update-pr-cache.sh ... & )`) — never run
# synchronously inside statusline.sh, or the GitHub API call will lag the line.
#
# Args: <toplevel_dir> <branch> <cache_file>
# Writes: {"fetched_at": <epoch>, "pr": {"number","url","state"} | null}

TOPLEVEL="$1"
BRANCH="$2"
CACHE_FILE="$3"

if [ -z "$TOPLEVEL" ] || [ -z "$BRANCH" ] || [ -z "$CACHE_FILE" ]; then
    exit 0
fi

mkdir -p "$(dirname "$CACHE_FILE")" 2>/dev/null
NOW=$(date +%s)
TMP="${CACHE_FILE}.tmp.$$"

# gh auto-detects the repo from the working directory; pin the branch explicitly.
PR_JSON=$(cd "$TOPLEVEL" 2>/dev/null && gh pr view "$BRANCH" --json number,url,state 2>/dev/null)

if [ -n "$PR_JSON" ] && echo "$PR_JSON" | jq -e '.number' >/dev/null 2>&1; then
    echo "$PR_JSON" | jq --argjson now "$NOW" \
        '{fetched_at: $now, pr: {number: .number, url: .url, state: .state}}' > "$TMP" 2>/dev/null
else
    # No PR for this branch — cache the negative result to avoid re-querying every tick.
    printf '{"fetched_at":%s,"pr":null}\n' "$NOW" > "$TMP"
fi

# Clean up the de-dup lock the statusline may have created, then publish atomically.
rm -f "${CACHE_FILE}.lock" 2>/dev/null
mv -f "$TMP" "$CACHE_FILE" 2>/dev/null
