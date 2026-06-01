#!/usr/bin/env node
"use strict";

const path = require("path");
const log = require("../lib/log");
const { install } = require("../lib/install");
const { uninstall } = require("../lib/uninstall");
const { runDoctor } = require("../lib/doctor");
const {
  ALL_COMPONENTS,
  DEFAULT_COMPONENTS,
  COMPONENTS,
} = require("../lib/components");

const pkg = require("../package.json");

function parseArgs(argv) {
  const out = {
    command: null,
    dryRun: false,
    yes: false,
    all: false,
    minimal: false,
    with: [],
    claudeDir: null,
  };
  const rest = argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    switch (a) {
      case "-h":
      case "--help":
        out.command = "help";
        break;
      case "-v":
      case "--version":
        out.command = "version";
        break;
      case "--dry-run":
        out.dryRun = true;
        break;
      case "-y":
      case "--yes":
        out.yes = true;
        break;
      case "--all":
        out.all = true;
        break;
      case "--minimal":
        out.minimal = true;
        break;
      case "--with":
        out.with.push(
          ...(rest[++i] || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        );
        break;
      case "--claude-dir":
        out.claudeDir = rest[++i] || null;
        break;
      default:
        if (a.startsWith("--with=")) {
          out.with.push(
            ...a
              .slice("--with=".length)
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          );
        } else if (a.startsWith("--claude-dir=")) {
          out.claudeDir = a.slice("--claude-dir=".length);
        } else if (!a.startsWith("-") && !out.command) {
          out.command = a;
        } else {
          log.err(`Unknown argument: ${a}`);
          out.command = "help";
        }
    }
  }
  return out;
}

function resolveComponents(args) {
  if (args.all) return ALL_COMPONENTS.slice();
  if (args.minimal) return ["statusline"];
  const set = new Set(DEFAULT_COMPONENTS);
  for (const id of args.with) {
    if (!COMPONENTS[id]) {
      log.err(`Unknown component "${id}". Valid: ${ALL_COMPONENTS.join(", ")}`);
      process.exit(1);
    }
    set.add(id);
  }
  return ALL_COMPONENTS.filter((id) => set.has(id)); // stable order
}

function printHelp() {
  const lines = [
    `${log.bold("inray-cc-statusline")} v${pkg.version}`,
    `Share a curated Claude Code statusline + config by copying it into ~/.claude.`,
    "",
    log.bold("USAGE"),
    "  npx inray-cc-statusline [command] [options]",
    "",
    log.bold("COMMANDS"),
    "  install        Install components into ~/.claude (default)",
    "  uninstall      Remove what we installed and restore backups",
    "  doctor         Check required dependencies (jq, git, gh)",
    "  help           Show this help",
    "",
    log.bold("OPTIONS"),
    "  --with <ids>   Comma-separated extra components to add to the default",
    "  --all          Install every component",
    "  --minimal      Statusline only",
    "  --dry-run      Show what would change, write nothing",
    "  -y, --yes      Skip the confirmation prompt (required in non-interactive shells)",
    "  --claude-dir <path>   Target a custom config dir (default: ~/.claude)",
    "  -v, --version  Print version",
    "",
    log.bold("COMPONENTS"),
    ...ALL_COMPONENTS.map((id) => {
      const def = DEFAULT_COMPONENTS.includes(id) ? log.dim(" (default)") : "";
      return `  ${id.padEnd(12)} ${COMPONENTS[id].description}${def}`;
    }),
    "",
    log.bold("EXAMPLES"),
    "  npx inray-cc-statusline                       # statusline only (with confirm)",
    "  npx inray-cc-statusline --with hooks,sound    # + prettier hook + sound",
    "  npx inray-cc-statusline --all --yes           # everything, no prompt",
    "  npx inray-cc-statusline --dry-run             # preview",
    "  npx inray-cc-statusline uninstall             # revert",
  ];
  console.log(lines.join("\n"));
}

async function main() {
  const args = parseArgs(process.argv);
  const command = args.command || "install";

  switch (command) {
    case "help":
      printHelp();
      break;
    case "version":
      console.log(pkg.version);
      break;
    case "doctor":
      process.exitCode = runDoctor() ? 0 : 1;
      break;
    case "install":
      await install({
        components: resolveComponents(args),
        dryRun: args.dryRun,
        yes: args.yes,
        claudeDir: args.claudeDir,
        version: pkg.version,
      });
      break;
    case "uninstall":
      await uninstall({
        dryRun: args.dryRun,
        yes: args.yes,
        claudeDir: args.claudeDir,
      });
      break;
    default:
      log.err(`Unknown command: ${command}`);
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((e) => {
  log.err(e && e.message ? e.message : String(e));
  process.exitCode = 1;
});
