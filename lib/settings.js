"use strict";

const fs = require("fs");
const fsx = require("./fsx");

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Read and parse settings.json. Returns {data, existed, raw}. Throws on malformed JSON
 *  or a non-object top level so we never silently clobber a file we couldn't understand. */
function readSettings(file) {
  if (!fs.existsSync(file)) return { data: {}, existed: false, raw: null };
  const raw = fs.readFileSync(file, "utf8");
  if (raw.trim() === "") return { data: {}, existed: true, raw };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error(
      `Existing ${file} is not valid JSON (${e.message}). Refusing to modify it.`,
    );
  }
  if (!isPlainObject(parsed)) {
    throw new Error(
      `Existing ${file} is not a JSON object (found ${Array.isArray(parsed) ? "array" : typeof parsed}). Refusing to modify it.`,
    );
  }
  return { data: parsed, existed: true, raw };
}

function writeSettings(file, data) {
  fsx.writeFileAtomic(file, JSON.stringify(data, null, 2) + "\n");
}

/** Set the statusLine command. Returns the previous value (or null). */
function applyStatusLine(data, command) {
  const prev = data.statusLine
    ? JSON.parse(JSON.stringify(data.statusLine))
    : null;
  data.statusLine = { type: "command", command };
  return prev;
}

/** Does any hook under data.hooks[event] reference a command containing `needle`? */
function hookExists(data, event, needle) {
  const groups = (data.hooks && data.hooks[event]) || [];
  return groups.some(
    (g) =>
      Array.isArray(g.hooks) &&
      g.hooks.some(
        (h) => typeof h.command === "string" && h.command.includes(needle),
      ),
  );
}

/** Add a command hook for `event` if an equivalent one (matched by `needle`) isn't
 *  already present. Returns true if added. Idempotent. */
function ensureHook(data, event, matcher, command, needle) {
  if (hookExists(data, event, needle)) return false;
  data.hooks = data.hooks || {};
  data.hooks[event] = data.hooks[event] || [];
  data.hooks[event].push({ matcher, hooks: [{ type: "command", command }] });
  return true;
}

/** Remove only the hook groups whose command references `needle`; drop the event
 *  array if it becomes empty. Returns count removed. */
function removeHook(data, event, needle) {
  if (!data.hooks || !Array.isArray(data.hooks[event])) return 0;
  const before = data.hooks[event].length;
  data.hooks[event] = data.hooks[event].filter(
    (g) =>
      !(
        Array.isArray(g.hooks) &&
        g.hooks.some(
          (h) => typeof h.command === "string" && h.command.includes(needle),
        )
      ),
  );
  const removed = before - data.hooks[event].length;
  if (data.hooks[event].length === 0) delete data.hooks[event];
  if (Object.keys(data.hooks).length === 0) delete data.hooks;
  return removed;
}

function ourStatusLine(data, needle) {
  return (
    data.statusLine &&
    typeof data.statusLine.command === "string" &&
    data.statusLine.command.includes(needle)
  );
}

/** Restore the statusLine to its pre-install value (or remove it if there was none),
 *  but only when the current one is still ours — never clobber a user's later change.
 *  `prior` is the value captured at first install (object or null). */
function restoreStatusLine(data, needle, prior) {
  if (!ourStatusLine(data, needle)) return false;
  if (prior) data.statusLine = prior;
  else delete data.statusLine;
  return true;
}

/** Remove statusLine only if it points at our script. */
function removeStatusLine(data, needle) {
  if (ourStatusLine(data, needle)) {
    delete data.statusLine;
    return true;
  }
  return false;
}

module.exports = {
  readSettings,
  writeSettings,
  applyStatusLine,
  ensureHook,
  removeHook,
  removeStatusLine,
  restoreStatusLine,
  hookExists,
  isPlainObject,
};
