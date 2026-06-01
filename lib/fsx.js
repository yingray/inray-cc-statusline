"use strict";

const fs = require("fs");
const path = require("path");

const exists = (p) => fs.existsSync(p);

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function readText(p) {
  return fs.readFileSync(p, "utf8");
}

function writeText(p, text) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, text);
}

/** Write atomically: write a sibling temp file, then rename over the target, so a
 *  crash mid-write can never truncate the original (rename is atomic on the same fs). */
function writeFileAtomic(p, text) {
  ensureDir(path.dirname(p));
  const tmp = `${p}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, p);
}

function chmodExec(p) {
  // rwxr-xr-x
  fs.chmodSync(p, 0o755);
}

function removeFile(p) {
  try {
    fs.unlinkSync(p);
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  exists,
  ensureDir,
  copyFile,
  readText,
  writeText,
  writeFileAtomic,
  chmodExec,
  removeFile,
};
