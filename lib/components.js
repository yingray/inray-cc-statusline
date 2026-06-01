"use strict";

const settings = require("./settings");

// Needles used to detect "our" settings entries for idempotent install + surgical
// uninstall. Keep these stable across versions.
const NEEDLES = {
  statusline: "scripts/statusline.sh",
  prettier: "scripts/prettier-format.sh",
  notify: "scripts/notify-sound.sh",
};

/**
 * Each component declares:
 *   id, title, description
 *   files: [{ src (rel to payload), dest (rel to claude dir), exec }]
 *   applySettings(data, mkCmd)  — mutate settings.json (omit if none).
 *       mkCmd(relPath) builds the final (quoted-if-needed) command string.
 *   note(claudeDir)             — optional post-install hint string
 */
const COMPONENTS = {
  statusline: {
    id: "statusline",
    title: "Statusline",
    description:
      "Multi-line statusline: model, context bar, rate limits, git branch, PR status.",
    files: [
      {
        src: "scripts/statusline.sh",
        dest: "scripts/statusline.sh",
        exec: true,
      },
      {
        src: "scripts/update-pr-cache.sh",
        dest: "scripts/update-pr-cache.sh",
        exec: true,
      },
    ],
    applySettings: (data, mkCmd) =>
      settings.applyStatusLine(data, mkCmd("scripts/statusline.sh")),
    removeSettings: (data) =>
      settings.removeStatusLine(data, NEEDLES.statusline),
  },

  hooks: {
    id: "hooks",
    title: "Prettier hook",
    description:
      "Auto-format edited JS/TS/CSS/HTML files with Prettier (PostToolUse hook).",
    files: [
      {
        src: "scripts/prettier-format.sh",
        dest: "scripts/prettier-format.sh",
        exec: true,
      },
    ],
    applySettings: (data, mkCmd) =>
      settings.ensureHook(
        data,
        "PostToolUse",
        "Write|Edit|MultiEdit",
        mkCmd("scripts/prettier-format.sh"),
        NEEDLES.prettier,
      ),
    removeSettings: (data) =>
      settings.removeHook(data, "PostToolUse", NEEDLES.prettier),
  },

  sound: {
    id: "sound",
    title: "Notification sound",
    description:
      "Play a chime when Claude needs attention (Notification hook, cross-platform).",
    files: [
      {
        src: "scripts/notify-sound.sh",
        dest: "scripts/notify-sound.sh",
        exec: true,
      },
      {
        src: "assets/floraphonic-cute-level-up-3-189853.mp3",
        dest: "assets/floraphonic-cute-level-up-3-189853.mp3",
        exec: false,
      },
    ],
    applySettings: (data, mkCmd) =>
      settings.ensureHook(
        data,
        "Notification",
        "",
        mkCmd("scripts/notify-sound.sh"),
        NEEDLES.notify,
      ),
    removeSettings: (data) =>
      settings.removeHook(data, "Notification", NEEDLES.notify),
  },

  guidelines: {
    id: "guidelines",
    title: "Coding guidelines",
    description:
      "Ray's generic coding guidelines as a standalone, importable markdown file.",
    files: [
      {
        src: "guidelines/coding-guidelines.md",
        dest: "guidelines/coding-guidelines.md",
        exec: false,
      },
    ],
    note: () =>
      "Import the guidelines from your own CLAUDE.md by adding a line: @guidelines/coding-guidelines.md",
  },
};

const DEFAULT_COMPONENTS = ["statusline"];
const ALL_COMPONENTS = Object.keys(COMPONENTS);

module.exports = { COMPONENTS, DEFAULT_COMPONENTS, ALL_COMPONENTS, NEEDLES };
