// ============================================================
//  local-db.js — a this-computer-only replacement for Claude's
//  cloud "db" capability, used only in the standalone desktop
//  app build (see main.js / package.json in this folder).
//
//  It implements the exact same tiny collection()/doc() surface
//  that classboard.html's app code already talks to (onSnapshot,
//  get, set, update, delete, add) — backed by this window's own
//  IndexedDB instead of Claude's cloud store. That's what lets the
//  SAME classboard.html file run either as a Claude artifact
//  (cloud-synced, needs login) or as this desktop app (saved only
//  on this computer, no login, no internet needed after first
//  launch) with no changes to the app code itself.
//
//  Must be loaded with a plain <script src="local-db.js"></script>
//  BEFORE the board's own inline <script> tag, so window.__localDb
//  already exists by the time that script's initDb() runs.
// ============================================================
(function () {
  "use strict";

  var DB_NAME = "classboard-local";
  var STORE = "docs";

  var idbPromise = new Promise(function (resolve, reject) {
    var req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = function () {
      req.result.createObjectStore(STORE, { keyPath: "path" });
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });

  // Single-window app — no cross-process sync needed, so "realtime
  // listeners" just means: call back immediately with the current value,
  // then call back again whenever a write touches that same doc/collection.
  var listeners = {};
  function notify(key) {
    (listeners[key] || []).slice().forEach(function (fn) { fn(); });
  }
  function onChange(key, fn) {
    listeners[key] = listeners[key] || [];
    listeners[key].push(fn);
  }

  function idbGet(path) {
    return idbPromise.then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readonly");
        var req = tx.objectStore(STORE).get(path);
        req.onsuccess = function () { resolve(req.result ? req.result.data : undefined); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }
  function idbPut(path, data) {
    return idbPromise.then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put({ path: path, data: data });
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }
  function idbDelete(path) {
    return idbPromise.then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(path);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }
  function idbAllUnderPrefix(prefix) {
    return idbPromise.then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, "readonly");
        var req = tx.objectStore(STORE).getAll();
        req.onsuccess = function () {
          var rows = (req.result || []).filter(function (r) {
            return r.path.indexOf(prefix + "/") === 0;
          });
          resolve(rows.map(function (r) {
            return { id: r.path.slice(prefix.length + 1), data: r.data };
          }));
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function makeDocRef(path) {
    return {
      onSnapshot: function (cb, errCb) {
        function fire() {
          idbGet(path).then(function (data) {
            cb({ exists: data !== undefined, data: function () { return data; } });
          }, errCb);
        }
        onChange(path, fire);
        fire();
      },
      get: function () {
        return idbGet(path).then(function (data) {
          return { exists: data !== undefined, data: function () { return data; } };
        });
      },
      set: function (data) {
        return idbPut(path, data).then(function () { notify(path); });
      },
      update: function (patch) {
        return idbGet(path).then(function (cur) {
          var merged = Object.assign({}, cur || {}, patch);
          // Firestore-style update() merges nested plain-object fields one
          // level deep instead of overwriting them outright — needed here
          // because checklist checkbox toggles send {checked:{name:val}}
          // and a naive shallow merge would wipe out every OTHER student's
          // entry already inside `checked`.
          Object.keys(patch).forEach(function (k) {
            var newVal = patch[k], oldVal = cur && cur[k];
            if (newVal && typeof newVal === "object" && !Array.isArray(newVal) &&
                oldVal && typeof oldVal === "object" && !Array.isArray(oldVal)) {
              merged[k] = Object.assign({}, oldVal, newVal);
            }
          });
          return idbPut(path, merged);
        }).then(function () { notify(path); });
      },
      delete: function () {
        return idbDelete(path).then(function () { notify(path); });
      }
    };
  }

  var uidCounter = 0;
  function genId() {
    uidCounter += 1;
    return "local" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + uidCounter;
  }

  function makeCollectionRef(name) {
    return {
      doc: function (id) { return makeDocRef(name + "/" + id); },
      add: function (data) {
        var id = genId();
        return idbPut(name + "/" + id, data).then(function () {
          notify(name);
          return { id: id };
        });
      },
      get: function () {
        return idbAllUnderPrefix(name).then(function (rows) {
          return {
            empty: rows.length === 0,
            docs: rows.map(function (r) {
              return { id: r.id, data: function () { return r.data; } };
            })
          };
        });
      },
      onSnapshot: function (cb, errCb) {
        function fire() {
          idbAllUnderPrefix(name).then(function (rows) {
            cb({
              docs: rows.map(function (r) {
                return { id: r.id, data: function () { return r.data; } };
              })
            });
          }, errCb);
        }
        onChange(name, fire);
        fire();
      }
    };
  }

  window.__localDb = {
    doc: makeDocRef,
    collection: makeCollectionRef
  };
})();
