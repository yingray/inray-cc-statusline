"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");

const { STATE_DIRNAME, resolveClaudeDir } = require("./paths");
const fsx = require("./fsx");
const log = require("./log");
const settings = require("./settings");
const { NEEDLES } = require("./components");

const HOME_CLAUDE = path.join(os.homedir(), ".claude");
const disp = (claudeDir, rel) =>
  path.resolve(claudeDir) === HOME_CLAUDE
    ? `~/.claude/${rel}`
    : path.join(claudeDir, rel);

function promptYesNo(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(`${question} [y/N] `, (ans) => {
      rl.close();
      resolve(/^y(es)?$/i.test(ans.trim()));
    });
  });
}

async function uninstall(opts) {
  const claudeDir = resolveClaudeDir(opts);
  const statePath = path.join(claudeDir, STATE_DIRNAME, "state.json");

  if (!fs.existsSync(statePath)) {
    log.title("Nothing to uninstall.");
    log.plain(`  No install state found at ${statePath}`);
    log.plain(
      `  If a previous install was interrupted, look for backups under ${path.join(claudeDir, STATE_DIRNAME, "backups")}`,
    );
    return;
  }

  const state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  const created = (state.files || []).filter((f) => f.provenance === "created");
  const overwritten = (state.files || []).filter(
    (f) => f.provenance === "overwritten",
  );
  const settingsState = state.settings || {};

  log.title("inray-cc-statusline — uninstall");
  log.plain(
    `  installed: ${log.dim(state.installedAt)}  components: ${log.cyan((state.components || []).join(", "))}`,
  );

  // --- Plan ---
  if (created.length) {
    log.title("Will remove our files");
    for (const f of created)
      log.plain(`  ${log.red("delete")}   ${disp(claudeDir, f.rel)}`);
  }
  if (overwritten.length) {
    log.title("Will restore overwritten files");
    for (const f of overwritten)
      log.plain(`  ${log.green("restore")}  ${disp(claudeDir, f.rel)}`);
  }
  if (settingsState.managed) {
    log.title("settings.json");
    const slMsg = settingsState.priorStatusLine
      ? "restore your previous statusLine"
      : "remove our statusLine";
    log.plain(
      `  ${log.yellow(slMsg)}; remove our prettier/notification hooks (your other keys stay)`,
    );
  }

  if (opts.dryRun) {
    log.title("Dry run — nothing was changed.");
    return;
  }
  if (!opts.yes) {
    if (!process.stdin.isTTY) {
      log.err(
        "Non-interactive shell — re-run with --yes to uninstall, or --dry-run to preview.",
      );
      process.exitCode = 1;
      return;
    }
    const go = await promptYesNo("\nProceed with uninstall?");
    if (!go) {
      log.plain("Aborted.");
      return;
    }
  }

  // --- Execute ---
  // 1. Delete files we created.
  for (const f of created) {
    fsx.removeFile(path.join(claudeDir, f.rel));
    log.ok(`deleted  ${disp(claudeDir, f.rel)}`);
  }
  // 2. Restore files we overwrote, from the backup taken at first install.
  for (const f of overwritten) {
    if (f.backup && fs.existsSync(f.backup)) {
      fsx.copyFile(f.backup, path.join(claudeDir, f.rel));
      log.ok(`restored ${disp(claudeDir, f.rel)}`);
    } else {
      log.warn(`backup missing for ${f.rel} — left as-is`);
    }
  }
  // 3. Settings: restore the original statusLine, drop our hooks — preserve user edits.
  const settingsFile = path.join(claudeDir, "settings.json");
  if (settingsState.managed && fs.existsSync(settingsFile)) {
    const { data } = settings.readSettings(settingsFile);
    settings.restoreStatusLine(
      data,
      NEEDLES.statusline,
      settingsState.priorStatusLine || null,
    );
    settings.removeHook(data, "PostToolUse", NEEDLES.prettier);
    settings.removeHook(data, "Notification", NEEDLES.notify);
    // If we created settings.json and nothing else remains, drop the empty file.
    if (!settingsState.existedBefore && Object.keys(data).length === 0) {
      fsx.removeFile(settingsFile);
      log.ok(
        `removed  ${disp(claudeDir, "settings.json")} (created by us and now empty)`,
      );
    } else {
      settings.writeSettings(settingsFile, data);
      log.ok(`cleaned  ${disp(claudeDir, "settings.json")}`);
    }
  }

  // 4. Drop the state file (keep the backup dir for safety).
  fsx.removeFile(statePath);

  log.title("Uninstalled.");
  log.plain(
    `  Install-time backups are kept under ${path.join(claudeDir, STATE_DIRNAME, "backups")} for safety.`,
  );
  log.plain("  Restart Claude Code to drop the statusline.");
}

module.exports = { uninstall };
