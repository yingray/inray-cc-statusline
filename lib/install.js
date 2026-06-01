"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const readline = require("readline");

const { PAYLOAD_DIR, STATE_DIRNAME, resolveClaudeDir } = require("./paths");
const fsx = require("./fsx");
const log = require("./log");
const settings = require("./settings");
const doctor = require("./doctor");
const { COMPONENTS } = require("./components");

const HOME_CLAUDE = path.join(os.homedir(), ".claude");

function isHomeClaude(claudeDir) {
  return path.resolve(claudeDir) === HOME_CLAUDE;
}

function cmdPrefixFor(claudeDir) {
  // Claude Code expands $HOME in statusLine/hook commands, so prefer the portable
  // form for the default location; fall back to an absolute path for custom dirs.
  return isHomeClaude(claudeDir) ? "$HOME/.claude" : path.resolve(claudeDir);
}

// Quote a command path only when it contains whitespace. Double quotes keep $HOME
// expandable, so the default `$HOME/.claude/...` stays bare and familiar while a
// custom dir with spaces becomes `"…/scripts/statusline.sh"`.
function shCmd(p) {
  return /\s/.test(p) ? `"${p}"` : p;
}

function mkCmdFor(claudeDir) {
  const prefix = cmdPrefixFor(claudeDir);
  return (rel) => shCmd(`${prefix}/${rel}`);
}

// Display path: keep the friendly ~/.claude shorthand only when that is the real target.
function disp(claudeDir, rel) {
  return isHomeClaude(claudeDir)
    ? `~/.claude/${rel}`
    : path.join(claudeDir, rel);
}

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

/** Collect the deduped file operations for the selected components. */
function buildFileOps(componentIds, claudeDir) {
  const seen = new Set();
  const ops = [];
  for (const id of componentIds) {
    for (const f of COMPONENTS[id].files || []) {
      if (seen.has(f.dest)) continue;
      seen.add(f.dest);
      const src = path.join(PAYLOAD_DIR, f.src);
      if (!fs.existsSync(src)) throw new Error(`Payload file missing: ${src}`);
      ops.push({
        src,
        dest: path.join(claudeDir, f.dest),
        destRel: f.dest,
        exec: !!f.exec,
        exists: fs.existsSync(path.join(claudeDir, f.dest)),
      });
    }
  }
  return ops;
}

/** Apply the selected components' settings changes to a clone; report what changed. */
function buildSettingsPreview(componentIds, claudeDir, mkCmd) {
  const file = path.join(claudeDir, "settings.json");
  const { data, existed } = settings.readSettings(file);
  const before = JSON.stringify(data, null, 2);
  let prevStatusLine = null;
  const touched = [];
  for (const id of componentIds) {
    const comp = COMPONENTS[id];
    if (!comp.applySettings) continue;
    const r = comp.applySettings(data, mkCmd);
    if (id === "statusline") prevStatusLine = r;
    touched.push(id);
  }
  const after = JSON.stringify(data, null, 2);
  return {
    file,
    existed,
    data,
    changed: before !== after,
    prevStatusLine,
    touched,
  };
}

function loadPriorState(stateDir) {
  const p = path.join(stateDir, "state.json");
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null; // corrupt state — treat as a fresh install
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function install(opts) {
  const claudeDir = resolveClaudeDir(opts);
  const mkCmd = mkCmdFor(claudeDir);
  const componentIds = opts.components;

  log.title("inray-cc-statusline — install");
  log.plain(`  target: ${log.cyan(claudeDir)}`);
  log.plain(`  components: ${log.cyan(componentIds.join(", "))}`);

  const fileOps = buildFileOps(componentIds, claudeDir);
  const settingsPreview = buildSettingsPreview(componentIds, claudeDir, mkCmd);

  // --- Show the plan ---
  log.title("Files");
  for (const op of fileOps) {
    const tag = op.exists ? log.yellow("overwrite") : log.green("create");
    log.plain(`  ${tag}  ${disp(claudeDir, op.destRel)}`);
  }
  log.title("settings.json");
  if (!settingsPreview.changed) {
    log.ok("already up to date — no changes needed");
  } else {
    const slCmd = mkCmd("scripts/statusline.sh");
    if (settingsPreview.prevStatusLine) {
      log.plain(
        `  statusLine: ${log.dim(settingsPreview.prevStatusLine.command || "(object)")} ${log.dim("→")} ${log.cyan(slCmd)}`,
      );
    } else if (componentIds.includes("statusline")) {
      log.plain(`  statusLine: ${log.green("add")} → ${log.cyan(slCmd)}`);
    }
    if (settingsPreview.touched.includes("hooks"))
      log.plain(`  hooks.PostToolUse: ${log.green("+ prettier-format.sh")}`);
    if (settingsPreview.touched.includes("sound"))
      log.plain(`  hooks.Notification: ${log.green("+ notify-sound.sh")}`);
    log.plain(
      `  ${log.dim("(your permissions, plugins, env and other keys are left untouched)")}`,
    );
  }

  if (opts.dryRun) {
    log.title("Dry run — nothing was written.");
    doctor.runDoctor();
    return;
  }

  // --- Confirm ---
  if (!opts.yes) {
    if (!process.stdin.isTTY) {
      log.title("Non-interactive shell detected.");
      log.err(
        "Re-run with --yes to install without a prompt, or --dry-run to preview.",
      );
      process.exitCode = 1;
      return;
    }
    const go = await promptYesNo("\nApply these changes to your ~/.claude?");
    if (!go) {
      log.plain("Aborted. Nothing was written.");
      return;
    }
  }

  // --- Execute ---
  const stateDir = path.join(claudeDir, STATE_DIRNAME);
  const prior = loadPriorState(stateDir);
  const priorFiles = new Map(
    (prior && prior.files ? prior.files : []).map((r) => [r.rel, r]),
  );

  const backupDir = path.join(stateDir, "backups", timestamp());
  const backup = (rel) => {
    const to = path.join(backupDir, rel);
    fsx.copyFile(path.join(claudeDir, rel), to);
    return to;
  };

  // Files: carry prior provenance so re-installs never reclassify "created" → "overwritten".
  // Pre-existing user files at our paths are backed up before we overwrite them.
  const files = new Map(priorFiles);
  for (const op of fileOps) {
    if (priorFiles.has(op.destRel)) {
      // We already own this file — keep its original provenance/backup, just refresh content.
    } else if (op.exists) {
      files.set(op.destRel, {
        rel: op.destRel,
        provenance: "overwritten",
        backup: backup(op.destRel),
      });
    } else {
      files.set(op.destRel, {
        rel: op.destRel,
        provenance: "created",
        backup: null,
      });
    }
    fsx.copyFile(op.src, op.dest);
    if (op.exec) fsx.chmodExec(op.dest);
  }

  // settings.json: snapshot the current file (cheap) and remember the ORIGINAL statusLine
  // (captured once, at first install) so uninstall can truly restore it.
  let settingsRecord = (prior && prior.settings) || {
    existedBefore: settingsPreview.existed,
    backup: null,
    managed: false,
    priorStatusLine: null,
  };
  if (settingsPreview.changed) {
    const snap = settingsPreview.existed ? backup("settings.json") : null;
    if (!settingsRecord.managed) {
      settingsRecord = {
        existedBefore: settingsPreview.existed,
        backup: snap,
        managed: true,
        priorStatusLine: settingsPreview.prevStatusLine || null,
      };
    } else if (snap) {
      settingsRecord = { ...settingsRecord, backup: snap }; // refresh to the latest pre-change snapshot
    }
  }

  // Persist state BEFORE mutating settings.json, so a crash can never leave settings
  // changed with no recoverable state. (File copies above were each backed up first.)
  const state = {
    name: "inray-cc-statusline",
    version: opts.version || null,
    installedAt: new Date().toISOString(),
    claudeDir,
    components: componentIds,
    files: Array.from(files.values()),
    settings: settingsRecord,
  };
  fsx.writeFileAtomic(
    path.join(stateDir, "state.json"),
    JSON.stringify(state, null, 2) + "\n",
  );

  if (settingsPreview.changed) {
    settings.writeSettings(settingsPreview.file, settingsPreview.data); // atomic
  }

  // --- Summary ---
  log.title("Installed");
  for (const op of fileOps) {
    const rec = files.get(op.destRel);
    log.ok(
      `${rec.provenance === "created" ? "created " : "updated "} ${disp(claudeDir, op.destRel)}`,
    );
  }
  if (settingsPreview.changed)
    log.ok(`merged   ${disp(claudeDir, "settings.json")}`);
  if (fs.existsSync(backupDir))
    log.plain(`  ${log.dim("backup:")} ${backupDir}`);

  for (const id of componentIds) {
    const note = COMPONENTS[id].note && COMPONENTS[id].note(claudeDir);
    if (note) log.step(note);
  }

  doctor.runDoctor();

  log.title("Done.");
  log.plain(
    "  Restart Claude Code (or open a new session) to see the statusline.",
  );
  log.plain(
    `  Revert anytime: ${log.cyan("npx inray-cc-statusline uninstall")}`,
  );
}

module.exports = { install, cmdPrefixFor };
