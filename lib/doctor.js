"use strict";

const { execSync } = require("child_process");
const os = require("os");
const log = require("./log");

function has(cmd) {
  try {
    execSync(
      process.platform === "win32" ? `where ${cmd}` : `command -v ${cmd}`,
      {
        stdio: "ignore",
        shell: true,
      },
    );
    return true;
  } catch {
    return false;
  }
}

function installHint(tool) {
  const plat = os.platform();
  if (plat === "darwin") return `brew install ${tool}`;
  if (plat === "linux")
    return `sudo apt install ${tool}   (or your distro's package manager)`;
  return `install ${tool} and ensure it is on PATH`;
}

/** Returns true if no required dependency is missing. */
function runDoctor() {
  log.title("Dependency check");

  const checks = [
    { cmd: "jq", required: true, why: "parses the statusline JSON input" },
    { cmd: "git", required: true, why: "shows the current branch" },
    { cmd: "gh", required: false, why: "shows PR number/status (optional)" },
  ];

  let okAll = true;
  for (const ch of checks) {
    if (has(ch.cmd)) {
      log.ok(`${ch.cmd} found — ${ch.why}`);
    } else if (ch.required) {
      okAll = false;
      log.err(
        `${ch.cmd} MISSING (required) — ${ch.why}. Install: ${installHint(ch.cmd)}`,
      );
    } else {
      log.warn(
        `${ch.cmd} not found (optional) — ${ch.why}. Install: ${installHint(ch.cmd)}`,
      );
    }
  }

  log.warn(
    "A Nerd Font is recommended so the  (folder) and  (branch) glyphs render. https://nerdfonts.com",
  );
  return okAll;
}

module.exports = { runDoctor, has };
