"use strict";

const os = require("os");
const path = require("path");

const PKG_ROOT = path.resolve(__dirname, "..");
const PAYLOAD_DIR = path.join(PKG_ROOT, "payload", "claude");

/**
 * Resolve the target ~/.claude directory. Honors, in order:
 *   --claude-dir <path>  (passed through as opts.claudeDir)
 *   $CLAUDE_CONFIG_DIR    (Claude Code's own override)
 *   ~/.claude
 */
function resolveClaudeDir(opts = {}) {
  if (opts.claudeDir) return path.resolve(opts.claudeDir);
  if (process.env.CLAUDE_CONFIG_DIR)
    return path.resolve(process.env.CLAUDE_CONFIG_DIR);
  return path.join(os.homedir(), ".claude");
}

// Where we keep backups + install state, namespaced so we never collide with
// Claude Code's own files.
const STATE_DIRNAME = ".inray-cc-statusline";

module.exports = { PKG_ROOT, PAYLOAD_DIR, STATE_DIRNAME, resolveClaudeDir };
