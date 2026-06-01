"use strict";

// Smoke test: install/uninstall against a throwaway ~/.claude in a temp dir.
// Verifies the settings merge is surgical, idempotent, and reversible — the
// properties that matter when this runs on someone else's machine.

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { install } = require("../lib/install");
const { uninstall } = require("../lib/uninstall");

// Silence the chatty installer output during the test.
const origLog = console.log;
const origErr = console.error;
console.log = () => {};
console.error = () => {};
const restoreConsole = () => {
  console.log = origLog;
  console.error = origErr;
};

function tmpClaudeDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inray-cc-statusline-"));
  return path.join(dir, ".claude");
}

async function run() {
  const claudeDir = tmpClaudeDir();
  fs.mkdirSync(claudeDir, { recursive: true });

  // Seed a realistic pre-existing settings.json with user-owned keys we must NOT touch.
  const userSettings = {
    permissions: { allow: ["Bash(ls:*)"], defaultMode: "auto" },
    statusLine: { type: "command", command: "old-statusline.sh" },
    enabledPlugins: { "someones-plugin@market": true },
    theme: "light",
  };
  const settingsFile = path.join(claudeDir, "settings.json");
  fs.writeFileSync(settingsFile, JSON.stringify(userSettings, null, 2));

  // --- dry-run writes nothing ---
  await install({
    components: ["statusline"],
    dryRun: true,
    yes: true,
    claudeDir,
    version: "test",
  });
  assert.strictEqual(
    fs.readFileSync(settingsFile, "utf8"),
    JSON.stringify(userSettings, null, 2),
    "dry-run must not modify settings.json",
  );
  assert.ok(
    !fs.existsSync(path.join(claudeDir, "scripts")),
    "dry-run must not create scripts",
  );

  // --- real install, all components ---
  await install({
    components: ["statusline", "hooks", "sound", "guidelines"],
    yes: true,
    claudeDir,
    version: "test",
  });

  // files copied + executable
  for (const rel of [
    "scripts/statusline.sh",
    "scripts/update-pr-cache.sh",
    "scripts/prettier-format.sh",
    "scripts/notify-sound.sh",
  ]) {
    const p = path.join(claudeDir, rel);
    assert.ok(fs.existsSync(p), `${rel} should exist`);
    assert.ok(fs.statSync(p).mode & 0o100, `${rel} should be executable`);
  }
  assert.ok(
    fs.existsSync(
      path.join(claudeDir, "assets/floraphonic-cute-level-up-3-189853.mp3"),
    ),
    "mp3 copied",
  );
  assert.ok(
    fs.existsSync(path.join(claudeDir, "guidelines/coding-guidelines.md")),
    "guidelines copied",
  );

  // settings merged surgically
  let s = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  // A custom --claude-dir (the temp dir here) uses an absolute path, not $HOME/.claude.
  assert.strictEqual(
    s.statusLine.command,
    path.join(claudeDir, "scripts/statusline.sh"),
    "statusLine repointed",
  );
  assert.deepStrictEqual(
    s.permissions,
    userSettings.permissions,
    "permissions untouched",
  );
  assert.deepStrictEqual(
    s.enabledPlugins,
    userSettings.enabledPlugins,
    "plugins untouched",
  );
  assert.strictEqual(s.theme, "light", "theme untouched");
  const postCmds = s.hooks.PostToolUse.flatMap((g) =>
    g.hooks.map((h) => h.command),
  );
  assert.ok(
    postCmds.some((c) => c.includes("prettier-format.sh")),
    "prettier hook added",
  );
  const notifCmds = s.hooks.Notification.flatMap((g) =>
    g.hooks.map((h) => h.command),
  );
  assert.ok(
    notifCmds.some((c) => c.includes("notify-sound.sh")),
    "notify hook added",
  );

  // backup + state recorded
  assert.ok(
    fs.existsSync(path.join(claudeDir, ".inray-cc-statusline/state.json")),
    "state.json written",
  );
  const state = JSON.parse(
    fs.readFileSync(
      path.join(claudeDir, ".inray-cc-statusline/state.json"),
      "utf8",
    ),
  );
  assert.ok(state.settings.managed, "settings recorded as managed");
  assert.ok(
    state.settings.backup && fs.existsSync(state.settings.backup),
    "old settings.json backed up",
  );
  assert.strictEqual(
    JSON.parse(fs.readFileSync(state.settings.backup, "utf8")).statusLine
      .command,
    "old-statusline.sh",
    "backup holds the original statusLine",
  );

  // --- idempotency: re-install must not duplicate hooks ---
  await install({
    components: ["statusline", "hooks", "sound", "guidelines"],
    yes: true,
    claudeDir,
    version: "test",
  });
  s = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  const prettierCount = s.hooks.PostToolUse.flatMap((g) => g.hooks).filter(
    (h) => h.command.includes("prettier-format.sh"),
  ).length;
  assert.strictEqual(
    prettierCount,
    1,
    "prettier hook must not duplicate on re-install",
  );

  // installed statusline.sh must be self-locating, not hardcoded to $HOME/.claude
  const slBody = fs.readFileSync(
    path.join(claudeDir, "scripts/statusline.sh"),
    "utf8",
  );
  assert.ok(
    slBody.includes('CLAUDE_DIR="$(dirname'),
    "statusline self-locates",
  );
  assert.ok(
    !slBody.includes("$HOME/.claude/scripts/update-pr-cache.sh"),
    "statusline must not hardcode $HOME/.claude for its helper",
  );

  // --- uninstall: the original statusLine is RESTORED, user keys preserved ---
  await uninstall({ yes: true, claudeDir });
  s = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
  assert.deepStrictEqual(
    s.statusLine,
    userSettings.statusLine,
    "pre-existing statusLine restored on uninstall (not lost)",
  );
  assert.deepStrictEqual(
    s.permissions,
    userSettings.permissions,
    "permissions still intact after uninstall",
  );
  assert.deepStrictEqual(
    s.enabledPlugins,
    userSettings.enabledPlugins,
    "plugins still intact after uninstall",
  );
  assert.ok(
    !s.hooks || !s.hooks.PostToolUse,
    "prettier hook removed (event dropped when empty)",
  );
  assert.ok(
    !fs.existsSync(path.join(claudeDir, "scripts/statusline.sh")),
    "created script deleted on uninstall",
  );

  // --- guard: a non-object settings.json is refused, not silently no-op'd ---
  const arrDir = tmpClaudeDir();
  fs.mkdirSync(arrDir, { recursive: true });
  fs.writeFileSync(path.join(arrDir, "settings.json"), "[1,2,3]");
  let rejected = false;
  try {
    await install({
      components: ["statusline"],
      yes: true,
      claudeDir: arrDir,
      version: "test",
    });
  } catch {
    rejected = true;
  }
  assert.ok(
    rejected,
    "install must refuse a settings.json that is not an object",
  );

  restoreConsole();
  console.log("✓ smoke test passed");
}

run().catch((e) => {
  restoreConsole();
  console.error("✗ smoke test FAILED:", e.message);
  process.exit(1);
});
