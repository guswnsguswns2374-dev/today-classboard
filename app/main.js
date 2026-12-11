// ============================================================
//  오늘의 우리반 — bootstrap (Electron entry point)
//
//  This tiny file is the only part that never changes through the
//  automatic updater, so it is kept deliberately small and boring.
//
//  It decides WHICH copy of the program to run:
//   - If the updater (see app-main.js → "automatic updates") has already
//     downloaded a newer version from GitHub Releases into
//     <userData>/updates/, run that one.
//   - Otherwise — or if that copy is missing, older than the one built
//     into this exe folder, fails to load, or failed to finish starting
//     twice in a row — run the built-in copy (./app-main.js).
//  Either way the classroom data (IndexedDB in userData) is the same.
// ============================================================
const { app } = require("electron");
const path = require("path");
const ofs = require("original-fs"); // plain file access, never treats .asar files as folders

// The test switch --user-data=<folder> must apply before userData is read.
const udArg = process.argv.find(function (a) { return a.indexOf("--user-data=") === 0; });
if (udArg) app.setPath("userData", path.resolve(udArg.slice("--user-data=".length)));

const BUILTIN_VERSION = require("./package.json").version;

function cmpVersion(a, b) {
  const pa = String(a).replace(/^v/, "").split(".").map(Number);
  const pb = String(b).replace(/^v/, "").split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

const UPDATES_DIR = path.join(app.getPath("userData"), "updates");
const CURRENT_JSON = path.join(UPDATES_DIR, "current.json");

function readCurrent() {
  try { return JSON.parse(ofs.readFileSync(CURRENT_JSON, "utf8")); } catch (e) { return null; }
}
function writeCurrent(cur) {
  try { ofs.writeFileSync(CURRENT_JSON, JSON.stringify(cur, null, 2)); } catch (e) { /* ignore */ }
}

function pickUpdated() {
  const cur = readCurrent();
  if (!cur || !cur.version || !cur.file || cur.bad) return null;
  if (cmpVersion(cur.version, BUILTIN_VERSION) <= 0) return null; // a newer zip was installed by hand
  const file = path.join(UPDATES_DIR, path.basename(cur.file));
  if (!ofs.existsSync(file)) return null;
  // Crash guard: app-main.js resets this counter once the board window
  // has actually loaded. Two starts in a row without that → give up on
  // this download and use the built-in copy.
  if ((cur.pendingStarts || 0) >= 2) {
    cur.bad = true;
    writeCurrent(cur);
    return null;
  }
  cur.pendingStarts = (cur.pendingStarts || 0) + 1;
  writeCurrent(cur);
  return { file: file, version: cur.version };
}

const picked = pickUpdated();
global.__classboard = {
  builtinVersion: BUILTIN_VERSION,
  runningVersion: picked ? picked.version : BUILTIN_VERSION,
  fromUpdate: !!picked,
  updatesDir: UPDATES_DIR,
  currentJson: CURRENT_JSON,
  cmpVersion: cmpVersion
};

if (picked) {
  try {
    require(path.join(picked.file, "app-main.js"));
  } catch (e) {
    const cur = readCurrent() || {};
    cur.bad = true;
    cur.error = String(e && e.stack || e).slice(0, 2000);
    writeCurrent(cur);
    global.__classboard.runningVersion = BUILTIN_VERSION;
    global.__classboard.fromUpdate = false;
    require("./app-main.js");
  }
} else {
  require("./app-main.js");
}
