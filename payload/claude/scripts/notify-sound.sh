#!/bin/bash
# Claude Code Notification hook: play a short chime when Claude needs attention.
# Cross-platform: tries macOS `afplay`, then common Linux players. Always exits 0
# so a missing audio player never blocks Claude.

# Resolve our install location so the asset is found regardless of where we live.
_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
SOUND="$(dirname "$_SCRIPT_DIR")/assets/floraphonic-cute-level-up-3-189853.mp3"
[ -f "$SOUND" ] || exit 0

if command -v afplay >/dev/null 2>&1; then            # macOS
    afplay "$SOUND" >/dev/null 2>&1 &
elif command -v ffplay >/dev/null 2>&1; then          # ffmpeg
    ffplay -nodisp -autoexit -loglevel quiet "$SOUND" >/dev/null 2>&1 &
elif command -v mpv >/dev/null 2>&1; then
    mpv --no-video --really-quiet "$SOUND" >/dev/null 2>&1 &
elif command -v paplay >/dev/null 2>&1; then          # PulseAudio (needs a decoder for mp3)
    paplay "$SOUND" >/dev/null 2>&1 &
fi

exit 0
