// ============================================================
//  오늘의 우리반 — standalone desktop app (Electron main process)
//  Started by main.js (bootstrap), which may run this file from an
//  updated copy downloaded from GitHub — see "automatic updates" below.
//
//  Opens the class board full-screen on a chosen monitor, with data
//  saved only on this computer (see local-db.js / index.html) — no
//  Claude account, no login, no internet connection required after
//  the very first launch.
//
//  Monitor picker: on first run (when more than one monitor is
//  detected) a small window opens showing one card per monitor, with
//  a big matching number flashed on each physical screen so it's
//  obvious which is which — click a card and the board opens there.
//  That choice is remembered for every future launch, including the
//  automatic one after rebooting.
//
//  Keyboard shortcuts (work anywhere while the board window has
//  focus):
//    Ctrl+Shift+M   — reopen the monitor picker
//    Ctrl+Shift+F   — toggle full screen on/off
//    Ctrl+Shift+Q   — quit
// ============================================================
const { app, BrowserWindow, screen, ipcMain, net, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");

// ---------------- developer/test switches ----------------
// None of these are used in normal operation (double-clicking the exe
// passes no arguments). They exist so a new build can be checked without
// touching the real classroom data or the real autostart entry:
//   --user-data=<folder>   use a separate data folder instead of the real one
//   --no-autostart         don't register "run at login"
//   --windowed             don't force full screen / restore on minimize
//   --dev-log=<file>       write the board page's console output to a file
//   --dev-script=<file>    run this JS file inside the board page after load
//   --dev-shot=<file.png>  save a screenshot after --dev-wait ms (default 8000)
//   --dev-quit             quit right after the screenshot
//   --dev-update-url=<url> read "latest release" JSON from this URL instead
//                          of GitHub, and check for updates right away
function argValue(name) {
  const prefix = "--" + name + "=";
  const hit = process.argv.find(function (a) { return a.indexOf(prefix) === 0; });
  return hit ? hit.slice(prefix.length) : null;
}
const DEV = {
  userData: argValue("user-data"),
  noAutostart: process.argv.includes("--no-autostart"),
  windowed: process.argv.includes("--windowed"),
  log: argValue("dev-log"),
  script: argValue("dev-script"),
  shot: argValue("dev-shot"),
  wait: parseInt(argValue("dev-wait") || "8000", 10),
  quit: process.argv.includes("--dev-quit"),
  updateUrl: argValue("dev-update-url")
};
if (DEV.userData) app.setPath("userData", path.resolve(DEV.userData));

const CONFIG_PATH = path.join(app.getPath("userData"), "board-window-config.json");

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  } catch (e) {
    return {};
  }
}
function saveConfig(cfg) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg));
  } catch (e) {
    console.warn("설정 저장 실패:", e);
  }
}

let mainWindow = null;
let pickerWindow = null;
let identifyWindows = [];
let cfg = loadConfig();

function currentDisplayIndex() {
  const displays = screen.getAllDisplays();
  const idx = typeof cfg.displayIndex === "number" ? cfg.displayIndex : 0;
  return idx >= 0 && idx < displays.length ? idx : 0;
}

function moveToDisplay(index) {
  if (!mainWindow) return;
  const displays = screen.getAllDisplays();
  const target = displays[index] || displays[0];
  cfg.displayIndex = displays.indexOf(target);
  saveConfig(cfg);
  mainWindow.setFullScreen(false);
  mainWindow.setBounds(target.bounds);
  mainWindow.setFullScreen(true);
}

// ---------------- monitor picker ----------------

function clearIdentifyOverlays() {
  identifyWindows.forEach(function (w) {
    if (!w.isDestroyed()) w.close();
  });
  identifyWindows = [];
}

// One borderless, click-through, always-on-top window per physical
// monitor, each just showing a big number — the same trick Windows'
// own "Identify" button uses, so a person can match a picker card to
// an actual screen without guessing.
function showIdentifyOverlays() {
  clearIdentifyOverlays();
  screen.getAllDisplays().forEach(function (d, i) {
    const w = new BrowserWindow({
      x: d.bounds.x,
      y: d.bounds.y,
      width: d.bounds.width,
      height: d.bounds.height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      movable: false,
      hasShadow: false,
      webPreferences: { sandbox: true }
    });
    w.setIgnoreMouseEvents(true);
    w.setAlwaysOnTop(true, "screen-saver");
    const html =
      '<!doctype html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;' +
      'height:100vh;background:rgba(20,20,20,.55);">' +
      '<div style="font-family:-apple-system,\'Malgun Gothic\',sans-serif;color:#fff;font-size:min(30vw,260px);' +
      'font-weight:800;text-shadow:0 6px 24px rgba(0,0,0,.6);">' + (i + 1) + "</div>" +
      "</body></html>";
    w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
    identifyWindows.push(w);
  });
}

function openMonitorPicker() {
  const displays = screen.getAllDisplays();
  if (pickerWindow && !pickerWindow.isDestroyed()) {
    pickerWindow.focus();
    showIdentifyOverlays();
    return;
  }
  showIdentifyOverlays();

  const primaryId = screen.getPrimaryDisplay().id;
  const cursor = screen.getCursorScreenPoint();
  const nearest = screen.getDisplayNearestPoint(cursor);

  const cards = displays
    .map(function (d, i) {
      const isPrimary = d.id === primaryId;
      return (
        '<button class="card" data-idx="' + i + '">' +
        '<div class="num">' + (i + 1) + "</div>" +
        '<div class="res">' + d.bounds.width + " × " + d.bounds.height + (isPrimary ? " · 주 모니터" : "") + "</div>" +
        '<div class="pick">이 모니터로 열기</div>' +
        "</button>"
      );
    })
    .join("");

  const html =
    '<!doctype html><html><head><meta charset="utf-8"><style>' +
    'body{margin:0;font-family:-apple-system,"Malgun Gothic",sans-serif;background:#F6F3EC;color:#242320;' +
    "display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:16px;" +
    "-webkit-user-select:none;user-select:none;overflow-y:auto;}" +
    "h1{font-size:17px;margin:0;text-align:center;}" +
    "p{font-size:12.5px;color:#726C5E;margin:0;text-align:center;max-width:380px;line-height:1.5;}" +
    ".grid{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;max-width:600px;padding:0 20px;}" +
    ".card{width:158px;padding:16px 8px;border-radius:14px;border:1.5px solid #E4DFD3;background:#fff;" +
    "cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:7px;font-family:inherit;}" +
    ".card:hover{border-color:#1F7A6C;background:#FBF9F4;}" +
    ".num{width:38px;height:38px;border-radius:999px;background:#DCEEE9;color:#1F7A6C;font-weight:700;" +
    "font-size:17px;display:flex;align-items:center;justify-content:center;}" +
    ".res{font-size:11.5px;color:#726C5E;}" +
    ".pick{font-size:12.5px;font-weight:700;color:#1F7A6C;}" +
    "</style></head><body>" +
    "<h1>어느 모니터에 학급 보드를 띄울까요?</h1>" +
    "<p>각 모니터 화면에 지금 큰 숫자가 표시돼 있어요. 같은 숫자가 보이는 버튼을 눌러주세요.</p>" +
    '<div class="grid">' + cards + "</div>" +
    "<script>" +
    'document.querySelectorAll(".card").forEach(function(el){' +
    'el.addEventListener("click", function(){' +
    "window.pickerAPI.choose(Number(el.getAttribute('data-idx')));" +
    "});});" +
    "</script>" +
    "</body></html>";

  // Card grid wraps at 3-per-row (see .grid's max-width above), so the
  // window needs more height when there are more than 3 monitors to pick
  // from — sized to fit the extra rows instead of clipping them.
  const cols = 3;
  const rows = Math.ceil(displays.length / cols);
  const pickerHeight = Math.min(760, Math.max(300, 170 + rows * 132));

  pickerWindow = new BrowserWindow({
    width: 640,
    height: pickerHeight,
    x: Math.round(nearest.bounds.x + nearest.bounds.width / 2 - 320),
    y: Math.round(nearest.bounds.y + nearest.bounds.height / 2 - pickerHeight / 2),
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    title: "모니터 선택 — 오늘의 우리반",
    webPreferences: {
      preload: path.join(__dirname, "preload-picker.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  pickerWindow.setMenuBarVisibility(false);
  pickerWindow.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  pickerWindow.on("closed", function () {
    pickerWindow = null;
    clearIdentifyOverlays();
  });
}

ipcMain.on("picker:choose", function (event, idx) {
  moveToDisplay(idx);
  if (pickerWindow && !pickerWindow.isDestroyed()) pickerWindow.close();
});

// ---------------- weather · school meal · 전북AI ----------------
//
// The board page itself never talks to the internet directly. It asks
// this main process (through preload-board.js) for exactly these few
// things, and every address is built HERE from fixed hosts — the page
// can only pass search words, codes and coordinates, never a URL:
//   - 나이스 교육정보 개방포털 (open.neis.go.kr): school search, meals
//   - Open-Meteo (open-meteo.com): weather, fine dust, place search
//   - 전북AI API Gateway (api.baze.co): the optional "오늘의 한마디"
// The 전북AI API key is stored only in this computer's user data folder,
// encrypted with Windows' own per-user protection (safeStorage/DPAPI),
// and is never handed back to the page — the page only learns whether a
// key is registered and its last 4 characters.

const NEIS_BASE = "https://open.neis.go.kr/hub/";
const JBAI_BASE = "https://api.baze.co/v1/gateway/";

function fetchWithTimeout(url, options, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(function () { ctl.abort(); }, ms || 15000);
  const doFetch = typeof net.fetch === "function" ? net.fetch.bind(net) : fetch;
  return doFetch(url, Object.assign({}, options || {}, { signal: ctl.signal }))
    .finally(function () { clearTimeout(timer); });
}

async function getJson(url, options, ms) {
  let res;
  try {
    res = await fetchWithTimeout(url, options, ms);
  } catch (e) {
    throw new Error(e && e.name === "AbortError" ? "응답이 너무 늦어요 (시간 초과)" : "인터넷에 연결할 수 없어요");
  }
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  if (!res.ok) {
    let msg = body && (body.error || body.detail || body.message) || ("HTTP " + res.status);
    if (msg && typeof msg === "object") msg = msg.message || msg.detail || JSON.stringify(msg);
    const err = new Error(String(msg));
    err.status = res.status;
    throw err;
  }
  if (body === null) throw new Error("응답 형식을 읽을 수 없어요");
  return body;
}

function str(v, max) {
  return String(v == null ? "" : v).trim().slice(0, max || 100);
}

// NEIS answers {"RESULT":{"CODE":"INFO-200"}} when there's simply nothing
// (no meal that day, no school with that name) — that's an empty list,
// not an error.
function neisRows(body, key) {
  if (body && body.RESULT && body.RESULT.CODE === "INFO-200") return [];
  if (body && body.RESULT && body.RESULT.CODE !== "INFO-000") {
    throw new Error("나이스: " + (body.RESULT.MESSAGE || body.RESULT.CODE));
  }
  const block = body && body[key];
  if (!Array.isArray(block)) return [];
  const head = block[0] && block[0].head;
  const result = head && head.find(function (h) { return h.RESULT; });
  if (result && result.RESULT.CODE !== "INFO-000" && result.RESULT.CODE !== "INFO-200") {
    throw new Error("나이스: " + (result.RESULT.MESSAGE || result.RESULT.CODE));
  }
  return (block[1] && block[1].row) || [];
}

function neisUrl(service, params, neisKey) {
  const q = new URLSearchParams(Object.assign({ Type: "json", pIndex: "1", pSize: "50" }, params));
  if (neisKey) q.set("KEY", neisKey);
  return NEIS_BASE + service + "?" + q.toString();
}

// ---- 전북AI key storage ----
function keyPath() { return path.join(app.getPath("userData"), "jbai-key.dat"); }
function readJbaiKey() {
  try {
    const buf = fs.readFileSync(keyPath());
    const tag = buf.slice(0, 4).toString("latin1");
    if (tag === "ENC1") return safeStorage.decryptString(buf.slice(4));
    if (tag === "RAW1") return buf.slice(4).toString("utf8");
  } catch (e) { /* no key yet */ }
  return null;
}
function writeJbaiKey(key) {
  const p = keyPath();
  if (!key) {
    try { fs.unlinkSync(p); } catch (e) { /* already gone */ }
    return;
  }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const buf = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from("ENC1", "latin1"), safeStorage.encryptString(key)])
    : Buffer.concat([Buffer.from("RAW1", "latin1"), Buffer.from(key, "utf8")]);
  fs.writeFileSync(p, buf);
}
function keyStatus() {
  const k = readJbaiKey();
  return { hasKey: !!k, hint: k ? k.slice(-4) : "", encrypted: safeStorage.isEncryptionAvailable() };
}
function jbaiHeaders() {
  const k = readJbaiKey();
  if (!k) throw new Error("전북AI API 키가 등록되지 않았어요");
  return { "Authorization": "Bearer " + k, "Content-Type": "application/json" };
}

// Turn 전북AI gateway errors into something a teacher can act on.
function jbaiError(e) {
  const raw = (e && e.message) || "";
  const st = e && e.status;
  let msg = raw;
  if (st === 401) msg = "API 키가 올바르지 않아요. 전북AI → API Gateway에서 키를 다시 복사해 등록해주세요";
  else if (st === 402 || /credit|크레딧/i.test(raw)) msg = "전북AI 크레딧이 부족해요. 전북AI에서 잔여 크레딧을 확인해주세요";
  else if (st === 403) msg = "이 모델은 API로 쓸 수 없거나 권한이 없어요. 다른 모델을 골라주세요";
  else if (st === 404) msg = "모델을 찾을 수 없어요. 「목록 불러오기」로 모델을 다시 골라주세요";
  else if (st === 429) msg = "요청이 너무 많아요. 잠시 후 다시 시도해주세요";
  else if (st >= 500) msg = "전북AI 서버가 잠시 응답하지 않아요. 나중에 다시 시도해주세요";
  const out = new Error(msg + (st && msg !== raw ? " (" + st + ")" : ""));
  out.status = st;
  return out;
}

// Every handler answers {ok:true, data} or {ok:false, error} so the page
// always gets a readable Korean message instead of a lost exception.
function handle(channel, fn) {
  ipcMain.handle(channel, async function (event, arg) {
    try {
      return { ok: true, data: await fn(arg || {}) };
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e), status: e && e.status };
    }
  });
}

handle("net:schoolSearch", async function (q) {
  const name = str(q.name, 40);
  if (!name) throw new Error("학교 이름을 입력해주세요");
  const params = { SCHUL_NM: name };
  if (q.atpt) params.ATPT_OFCDC_SC_CODE = str(q.atpt, 5);
  const body = await getJson(neisUrl("schoolInfo", params, str(q.neisKey, 64)));
  return neisRows(body, "schoolInfo").map(function (r) {
    return {
      atpt: r.ATPT_OFCDC_SC_CODE, atptName: r.ATPT_OFCDC_SC_NM,
      code: r.SD_SCHUL_CODE, name: r.SCHUL_NM, kind: r.SCHUL_KND_SC_NM,
      addr: r.ORG_RDNMA || ""
    };
  });
});

handle("net:meal", async function (q) {
  const ymd = str(q.ymd, 8);
  if (!/^\d{8}$/.test(ymd) || !q.atpt || !q.school) throw new Error("학교가 설정되지 않았어요");
  const body = await getJson(neisUrl("mealServiceDietInfo", {
    ATPT_OFCDC_SC_CODE: str(q.atpt, 5), SD_SCHUL_CODE: str(q.school, 10), MLSV_YMD: ymd
  }, str(q.neisKey, 64)));
  return neisRows(body, "mealServiceDietInfo").map(function (r) {
    return { typeCode: r.MMEAL_SC_CODE, type: r.MMEAL_SC_NM, dishes: r.DDISH_NM || "", cal: r.CAL_INFO || "" };
  });
});

handle("net:weather", async function (q) {
  const lat = Number(q.lat), lon = Number(q.lon);
  if (!isFinite(lat) || !isFinite(lon)) throw new Error("날씨 지역이 설정되지 않았어요");
  const ll = "latitude=" + lat.toFixed(4) + "&longitude=" + lon.toFixed(4) + "&timezone=Asia%2FSeoul";
  const wx = await getJson("https://api.open-meteo.com/v1/forecast?" + ll +
    "&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1");
  let air = null;
  try {
    air = await getJson("https://air-quality-api.open-meteo.com/v1/air-quality?" + ll + "&current=pm10,pm2_5", null, 10000);
  } catch (e) { air = null; } // fine dust is a bonus — weather alone is still useful
  const c = wx.current || {}, d = wx.daily || {};
  return {
    temp: c.temperature_2m, feels: c.apparent_temperature, code: c.weather_code, isDay: c.is_day,
    max: d.temperature_2m_max && d.temperature_2m_max[0],
    min: d.temperature_2m_min && d.temperature_2m_min[0],
    rainProb: d.precipitation_probability_max && d.precipitation_probability_max[0],
    dayCode: d.weather_code && d.weather_code[0],
    pm10: air && air.current ? air.current.pm10 : null,
    pm25: air && air.current ? air.current.pm2_5 : null,
    at: Date.now()
  };
});

handle("net:geocode", async function (q) {
  const name = str(q.name, 40);
  if (!name) throw new Error("지역 이름이 없어요");
  const body = await getJson("https://geocoding-api.open-meteo.com/v1/search?count=5&language=ko&countryCode=KR&name=" +
    encodeURIComponent(name));
  return (body.results || []).map(function (r) {
    return { name: r.name, admin: r.admin1 || "", lat: r.latitude, lon: r.longitude };
  });
});

handle("ai:status", async function () { return keyStatus(); });

handle("ai:setKey", async function (q) {
  const key = str(q.key, 400);
  if (key && /\s/.test(key)) throw new Error("키에 공백이 들어 있어요. 다시 복사해 붙여넣어 주세요");
  writeJbaiKey(key || null);
  return keyStatus();
});

handle("ai:models", async function () {
  const body = await getJson(JBAI_BASE + "models/?type=llm", { headers: jbaiHeaders() }).catch(function (e) { throw jbaiError(e); });
  return (body.data || [])
    .filter(function (m) { return !m.type || m.type === "llm"; })
    .map(function (m) { return { id: m.id, owner: m.owned_by || "" }; });
});

handle("ai:generate", async function (q) {
  const model = str(q.model, 80);
  if (!model) throw new Error("사용할 모델을 골라주세요");
  const payload = {
    model: model,
    messages: [
      { role: "system", content: str(q.system, 4000) },
      { role: "user", content: str(q.prompt, 4000) }
    ],
    max_tokens: 2000
  };
  // Keep "thinking" short on models that support the knob — this is a
  // one-line greeting, not a reasoning task, and thinking costs credits.
  if (/^(gpt-|gemini-|o\d)/.test(model)) payload.reasoning_effort = "low";
  const body = await getJson(JBAI_BASE + "chat/completions/", {
    method: "POST", headers: jbaiHeaders(), body: JSON.stringify(payload)
  }, 60000).catch(function (e) { throw jbaiError(e); });
  const msg = body.choices && body.choices[0] && body.choices[0].message;
  let text = msg && msg.content;
  if (Array.isArray(text)) {
    text = text.map(function (p) { return typeof p === "string" ? p : (p && p.text) || ""; }).join("");
  }
  text = String(text || "").trim();
  if (!text) throw new Error("AI가 빈 답을 보냈어요. 다른 모델로 다시 시도해보세요");
  return { text: text, credits: body.billing ? body.billing.deducted_credit : null };
});

// ---------------- automatic updates (GitHub Releases) ----------------
//
// How a new version reaches a classroom:
//   1. A new release is published on GitHub (see RELEASING.md in the
//      repository) with two files attached: app.asar (the whole program
//      except the Electron runtime, ~200 KB) and app.asar.sha256.
//   2. About a minute after start-up, and then every 6 hours, this checks
//      https://api.github.com/repos/<repo>/releases/latest. If its tag
//      (e.g. v1.2.0) is newer than the running version, it downloads
//      app.asar, checks the SHA-256 and the version inside it, and saves
//      it as <userData>/updates/app-<version>.asar + current.json.
//   3. main.js (the bootstrap) runs that file on the next start. The
//      board also restarts itself to apply it between 00:00 and 05:00,
//      or right away when the teacher presses "지금 적용" in settings.
// Classroom data is never touched by any of this.
const ofs = require("original-fs");
const crypto = require("crypto");
const PKG = require("./package.json");
const BOOT = global.__classboard || {
  builtinVersion: PKG.version, runningVersion: PKG.version, fromUpdate: false,
  updatesDir: path.join(app.getPath("userData"), "updates"),
  currentJson: path.join(app.getPath("userData"), "updates", "current.json"),
  cmpVersion: function (a, b) {
    const pa = String(a).replace(/^v/, "").split(".").map(Number), pb = String(b).replace(/^v/, "").split(".").map(Number);
    for (let i = 0; i < 3; i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
    return 0;
  }
};
const UPDATE_REPO = DEV.updateUrl ? "dev/test" : ((PKG.classboard && PKG.classboard.updateRepo) || "");
const RUNNING_VERSION = BOOT.runningVersion || PKG.version;

const updateState = {
  running: RUNNING_VERSION,
  builtin: BOOT.builtinVersion,
  fromUpdate: !!BOOT.fromUpdate,
  repo: UPDATE_REPO,
  status: UPDATE_REPO ? "idle" : "off",  // idle | checking | latest | downloading | ready | error | off
  latest: null,
  ready: null,                           // {version, notes} once downloaded
  error: "",
  checkedAt: 0
};

function readCurrentJson() {
  try { return JSON.parse(ofs.readFileSync(BOOT.currentJson, "utf8")); } catch (e) { return null; }
}
function writeCurrentJson(obj) {
  ofs.mkdirSync(BOOT.updatesDir, { recursive: true });
  ofs.writeFileSync(BOOT.currentJson, JSON.stringify(obj, null, 2));
}

// Called once the board page has loaded: this version starts fine.
function markStartupOk() {
  const cur = readCurrentJson();
  if (cur && BOOT.fromUpdate && cur.version === RUNNING_VERSION && cur.pendingStarts) {
    cur.pendingStarts = 0;
    try { writeCurrentJson(cur); } catch (e) { /* ignore */ }
  }
  // Tidy up downloads that are neither running nor waiting to run.
  try {
    const keep = new Set();
    if (cur && cur.file) keep.add(path.basename(cur.file));
    ofs.readdirSync(BOOT.updatesDir).forEach(function (f) {
      if (/^app-.*\.asar(\.tmp)?$/.test(f) && !keep.has(f)) {
        try { ofs.unlinkSync(path.join(BOOT.updatesDir, f)); } catch (e) { /* in use — next time */ }
      }
    });
  } catch (e) { /* no updates folder yet */ }
  // A download from an earlier session that is still waiting to be applied.
  if (cur && !cur.bad && cur.version && BOOT.cmpVersion(cur.version, RUNNING_VERSION) > 0 &&
      ofs.existsSync(path.join(BOOT.updatesDir, path.basename(cur.file)))) {
    updateState.ready = { version: cur.version, notes: cur.notes || "" };
    updateState.status = "ready";
  }
}

function sendUpdateState() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("update:state", updateState);
}

async function downloadBuffer(url, maxBytes) {
  let res;
  try {
    res = await fetchWithTimeout(url, { headers: { "User-Agent": "ClassBoard-Updater" } }, 120000);
  } catch (e) {
    throw new Error("업데이트 파일을 받지 못했어요 (인터넷 연결 확인)");
  }
  if (!res.ok) throw new Error("업데이트 파일을 받지 못했어요 (HTTP " + res.status + ")");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("업데이트 파일이 너무 커요");
  return buf;
}

let updateBusy = false;
async function checkForUpdate(manual) {
  if (!UPDATE_REPO || updateBusy) return updateState;
  if (!/^[\w.-]+\/[\w.-]+$/.test(UPDATE_REPO)) { updateState.status = "off"; return updateState; }
  updateBusy = true;
  updateState.status = "checking"; updateState.error = "";
  sendUpdateState();
  try {
    const rel = await getJson(DEV.updateUrl || ("https://api.github.com/repos/" + UPDATE_REPO + "/releases/latest"), {
      headers: { "Accept": "application/vnd.github+json", "User-Agent": "ClassBoard-Updater" }
    });
    const version = String(rel.tag_name || "").replace(/^v/, "");
    updateState.latest = version;
    updateState.checkedAt = Date.now();
    if (!/^\d+\.\d+\.\d+$/.test(version) || BOOT.cmpVersion(version, RUNNING_VERSION) <= 0) {
      if (!updateState.ready) updateState.status = "latest";
      return updateState;
    }
    if (updateState.ready && updateState.ready.version === version) { updateState.status = "ready"; return updateState; }
    const prev = readCurrentJson();
    if (prev && prev.bad && prev.version === version) {
      // This exact version already failed to start here — wait for the next one.
      updateState.status = "error";
      updateState.error = "v" + version + "이(가) 이 컴퓨터에서 제대로 시작되지 않아 건너뛰었어요. 다음 버전을 기다릴게요";
      return updateState;
    }
    const assets = rel.assets || [];
    const asarAsset = assets.find(function (a) { return a.name === "app.asar"; });
    const shaAsset = assets.find(function (a) { return a.name === "app.asar.sha256"; });
    if (!asarAsset || !shaAsset) throw new Error("새 버전(" + version + ")에 업데이트 파일이 없어요");

    updateState.status = "downloading";
    sendUpdateState();
    const shaText = (await downloadBuffer(shaAsset.browser_download_url, 4096)).toString("utf8");
    const expected = (shaText.match(/[a-f0-9]{64}/i) || [""])[0].toLowerCase();
    const data = await downloadBuffer(asarAsset.browser_download_url, 50 * 1024 * 1024);
    const actual = crypto.createHash("sha256").update(data).digest("hex");
    if (!expected || expected !== actual) throw new Error("받은 업데이트 파일이 손상됐어요 (검증 실패). 나중에 다시 받을게요");

    ofs.mkdirSync(BOOT.updatesDir, { recursive: true });
    const fileName = "app-" + version + ".asar";
    const finalPath = path.join(BOOT.updatesDir, fileName);
    const tmpPath = finalPath + ".tmp";
    ofs.writeFileSync(tmpPath, data);
    try { ofs.unlinkSync(finalPath); } catch (e) { /* not there */ }
    ofs.renameSync(tmpPath, finalPath);

    // Sanity check through Electron's own asar reader: right version, and
    // it really contains the program files.
    const innerPkg = JSON.parse(fs.readFileSync(path.join(finalPath, "package.json"), "utf8"));
    if (innerPkg.version !== version || !fs.existsSync(path.join(finalPath, "app-main.js")) ||
        !fs.existsSync(path.join(finalPath, "index.html"))) {
      throw new Error("업데이트 파일 내용이 올바르지 않아요");
    }
    const notes = String(rel.body || "").slice(0, 1500);
    writeCurrentJson({ version: version, file: fileName, notes: notes, sha256: actual, downloadedAt: new Date().toISOString(), pendingStarts: 0 });
    updateState.ready = { version: version, notes: notes };
    updateState.status = "ready";
    return updateState;
  } catch (e) {
    updateState.status = updateState.ready ? "ready" : "error";
    updateState.error = (e && e.message) || String(e);
    if (!manual) console.warn("업데이트 확인 실패:", updateState.error);
    return updateState;
  } finally {
    updateBusy = false;
    sendUpdateState();
  }
}

function applyUpdateNow() {
  if (!updateState.ready) return false;
  app.relaunch({ args: process.argv.slice(1) });
  app.exit(0);
  return true;
}

function startUpdateTimers() {
  if (!UPDATE_REPO) return;
  setTimeout(function () { checkForUpdate(false); }, DEV.updateUrl ? 3000 : 60 * 1000);
  setInterval(function () { checkForUpdate(false); }, 6 * 3600 * 1000);
  // Apply a waiting update quietly overnight (most classroom boards
  // simply stay on), never during the school day.
  setInterval(function () {
    const h = new Date().getHours();
    if (updateState.ready && h >= 0 && h < 5 && !DEV.windowed) applyUpdateNow();
  }, 10 * 60 * 1000);
}

handle("update:state", async function () { return updateState; });
handle("update:check", async function () { return checkForUpdate(true); });
handle("update:apply", async function () {
  if (!applyUpdateNow()) throw new Error("적용할 새 버전이 없어요");
  return true;
});

// ---------------- main board window ----------------

function attachDevHooks(win) {
  if (DEV.log) {
    fs.writeFileSync(DEV.log, "");
    win.webContents.on("console-message", function (e, level, message, line, sourceId) {
      fs.appendFileSync(DEV.log, "[" + level + "] " + message + "  (" + path.basename(sourceId || "") + ":" + line + ")\n");
    });
  }
  if (!DEV.script && !DEV.shot) return;
  win.webContents.once("did-finish-load", function () {
    if (DEV.script) {
      win.webContents.executeJavaScript(fs.readFileSync(DEV.script, "utf8")).catch(function (e) {
        if (DEV.log) fs.appendFileSync(DEV.log, "[dev-script error] " + e + "\n");
      });
    }
    if (DEV.shot) {
      setTimeout(function () {
        win.webContents.capturePage().then(function (img) {
          fs.writeFileSync(DEV.shot, img.toPNG());
          if (DEV.quit) app.quit();
        });
      }, DEV.wait);
    }
  });
}

function createWindow() {
  const displays = screen.getAllDisplays();
  const target = displays[currentDisplayIndex()] || screen.getPrimaryDisplay();

  mainWindow = new BrowserWindow({
    x: target.bounds.x,
    y: target.bounds.y,
    width: target.bounds.width,
    height: target.bounds.height,
    autoHideMenuBar: true,
    backgroundColor: "#F6F3EC",
    webPreferences: {
      preload: path.join(__dirname, "preload-board.js"),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.once("ready-to-show", function () {
    if (!DEV.windowed) mainWindow.setFullScreen(true);
    mainWindow.show();
  });
  mainWindow.loadFile(path.join(__dirname, "index.html")); // __dirname: the copy actually running (built-in or updated)
  mainWindow.webContents.once("did-finish-load", function () { markStartupOk(); sendUpdateState(); });
  attachDevHooks(mainWindow);

  mainWindow.webContents.on("before-input-event", function (event, input) {
    if (input.type !== "keyDown" || !input.control || !input.shift) return;
    const key = (input.key || "").toLowerCase();
    if (key === "m") {
      openMonitorPicker();
    } else if (key === "f") {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (key === "q") {
      app.quit();
    }
  });

  // Windows' "Show Desktop" shortcut (Win+D, or the small button at the
  // far right of the taskbar) minimizes every top-level window at once,
  // this one included — for a wall-mounted class board that means one
  // stray press (or a curious student) drops it straight to the bare
  // desktop. There's no way to opt a window out of that Windows-level
  // action ahead of time, so instead this catches it right after: as
  // soon as the window reports being minimized, immediately restore it
  // and put it back in full screen, so the board is back before anyone
  // really sees the desktop underneath.
  mainWindow.on("minimize", function () {
    if (DEV.windowed) return;
    setImmediate(function () {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.restore();
        mainWindow.setFullScreen(true);
        mainWindow.focus();
      }
    });
  });

  // If the monitor layout changes (cable unplugged, resolution change),
  // keep the board inside whatever screen it was last placed on instead
  // of leaving it stranded off-screen.
  screen.on("display-removed", function () {
    if (mainWindow) moveToDisplay(currentDisplayIndex());
  });
}

app.whenReady().then(function () {
  // Register (idempotent) so the board opens automatically every time
  // this computer starts up — equivalent to the old install_autostart.bat
  // step, but built in and always kept in sync with where the app
  // actually lives.
  try {
    if (!DEV.noAutostart) app.setLoginItemSettings({ openAtLogin: true, openAsHidden: false });
  } catch (e) {
    console.warn("자동 시작 등록 실패:", e);
  }

  const isFirstRun = typeof cfg.displayIndex !== "number";
  createWindow();
  startUpdateTimers();

  // Only bother asking when there's an actual choice to make — a single
  // monitor needs no picker, first run or not.
  if (isFirstRun && screen.getAllDisplays().length > 1) {
    openMonitorPicker();
  }

  app.on("activate", function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});
