const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("host", {
  call: (...a) => ipcRenderer.invoke("control", ...a),
  on: (f) => ipcRenderer.on("event", (e, ...a) => f(...a)),
});
