// Bridge for the main board window — exposes ONLY these few named
// requests (see the "weather · school meal · 전북AI" section of main.js).
// The page can pass search words, school codes, coordinates and prompt
// text, but never a URL, and it never gets the 전북AI API key back.
const { contextBridge, ipcRenderer } = require("electron");

function call(channel) {
  return function (arg) { return ipcRenderer.invoke(channel, arg || {}); };
}

contextBridge.exposeInMainWorld("boardNet", {
  schoolSearch: call("net:schoolSearch"),
  meal: call("net:meal"),
  weather: call("net:weather"),
  geocode: call("net:geocode"),
  aiStatus: call("ai:status"),
  aiSetKey: call("ai:setKey"),
  aiModels: call("ai:models"),
  aiGenerate: call("ai:generate"),
  updateState: call("update:state"),
  updateCheck: call("update:check"),
  updateApply: call("update:apply"),
  onUpdateState: function (cb) {
    ipcRenderer.on("update:state", function (event, st) { cb(st); });
  }
});
