"use strict";

// Color only when stdout is a TTY and NO_COLOR is unset.
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const ESC = "\x1b";
const c = (code, s) => (useColor ? `${ESC}[${code}m${s}${ESC}[0m` : s);

const log = {
  dim: (s) => c("2", s),
  bold: (s) => c("1", s),
  cyan: (s) => c("36", s),
  green: (s) => c("32", s),
  yellow: (s) => c("33", s),
  red: (s) => c("31", s),

  title: (s) => console.log("\n" + c("1", s)),
  step: (s) => console.log("  " + c("36", "•") + " " + s),
  ok: (s) => console.log("  " + c("32", "✓") + " " + s),
  warn: (s) => console.log("  " + c("33", "!") + " " + s),
  err: (s) => console.error("  " + c("31", "✗") + " " + s),
  plain: (s = "") => console.log(s),
};

module.exports = log;
