// Minimal, safe bridge for the monitor-picker window only — it exposes
// exactly one function (pick a monitor by index) instead of turning on
// full Node integration in that window.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pickerAPI", {
  choose: function (idx) { ipcRenderer.send("picker:choose", idx); }
});
