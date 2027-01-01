const { BrowserRun } = require("./browser");
let web;
const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut: g,
  dialog,
  safeStorage,
  shell,
  screen,
} = require("electron");
const { spawn, execFile } = require("child_process"),
  path = require("path"),
  fs = require("fs");
const test = process.argv.includes("--check");
const instanceTest =
  test && !app.isPackaged && process.argv.includes("--instances");
const testPids = new Set();
if (test)
  app.setPath(
    "userData",
    fs.mkdtempSync(path.join(app.getPath("temp"), "lf-")),
  );
const native = app.isPackaged
  ? path.join(process.resourcesPath, "native", "Native.exe")
  : path.join(__dirname, "Native/bin/Release/net8.0-windows/Native.exe");
const obsFile = path.join(app.getPath("userData"), "obs.json");
function obsSettings(includePassword = false) {
  if (!fs.existsSync(obsFile)) return null;
  try {
    const { port, encrypted } = JSON.parse(fs.readFileSync(obsFile, "utf8"));
    return includePassword
      ? {
          port,
          password: safeStorage.decryptString(Buffer.from(encrypted, "base64")),
        }
      : { port };
  } catch {
    throw Error("Re-enter the OBS connection in Settings.");
  }
}
let dragging;
let w,
  rec,
  bounds,
  max,
  mode = "full",
  busy = false;
const send = (...args) => {
  if (w && !w.isDestroyed()) w.webContents.send("event", ...args);
};
let updates;
const updateOptOut = path.join(app.getPath("userData"), "updates-disabled");
function startUpdates() {
  if (test || !app.isPackaged || process.platform !== "win32") return;
  const portable = !!process.env.PORTABLE_EXECUTABLE_FILE;
  updates = require("./updates").createUpdates({
    version: app.getVersion(),
    portable,
    automatic: !fs.existsSync(updateOptOut),
    updater: portable ? null : require("electron-updater").autoUpdater,
    notify: (state) => send("updates", state),
    busy: () => busy || !!rec || mode === "record",
    open: (url) => shell.openExternal(url),
  });
  function scheduledCheck() {
    if (updates.status().automatic) void updates.check();
  }
  setTimeout(scheduledCheck, 10000).unref();
  setInterval(scheduledCheck, 6 * 60 * 60 * 1000).unref();
}
async function drainRecorder() {
  const child = rec;
  if (!child) return;
  if (!child.draining) {
    child.draining = new Promise((resolve) => {
      const timer = setTimeout(() => child.kill(), 1500);
      child.once("close", () => {
        clearTimeout(timer);
        if (rec === child) rec = null;
        resolve();
      });
      child.stdin.on("error", () => {});
      child.stdin.end();
    });
  }
  await child.draining;
}
function end() {
  if (rec) {
    rec.kill();
    rec = null;
  }
  g.unregister("F8");
  g.unregister("F9");
}
let miniBounds;
function resize(m, width, height, top = true, opacity = 1) {
  if (mode === "mini") miniBounds = w.getBounds();
  if (mode === "full" && m !== "full") {
    bounds = w.getNormalBounds();
    max = w.isMaximized();
    if (max) w.unmaximize();
  }
  w.setAlwaysOnTop(m !== "full" && top);
  w.setOpacity(m === "full" ? 1 : opacity);
  if (m === "full") {
    if (bounds) w.setBounds(bounds);
    if (max) w.maximize();
  } else {
    const last = m === "mini" ? miniBounds : null;
    const a = screen.getDisplayMatching(last || w.getBounds()).workArea;
    width = Math.min(width, a.width);
    height = Math.min(height, a.height);
    w.setBounds({
      x: Math.max(
        a.x,
        Math.min(
          last?.x ?? a.x + Math.floor((a.width - width) / 2),
          a.x + a.width - width,
        ),
      ),
      y: Math.max(a.y, Math.min(last?.y ?? a.y + 16, a.y + a.height - height)),
      width,
      height,
    });
  }
  mode = m;
}
ipcMain.handle("control", async (e, op, ...a) => {
  switch (op) {
    case "update-status":
      return (
        updates?.status() ?? { version: app.getVersion(), phase: "disabled" }
      );
    case "update-check":
      void updates?.check();
      return;
    case "update-automatic":
      if (!updates || typeof a[0] !== "boolean") return;
      if (a[0]) fs.rmSync(updateOptOut, { force: true });
      else fs.writeFileSync(updateOptOut, "");
      updates.setAutomatic(a[0]);
      return;
    case "update-install": {
      if (!updates || busy || rec || mode === "record") return false;
      const state = updates.status();
      if (
        state.phase === "ready" &&
        dialog.showMessageBoxSync(w, {
          message: "Restart LumaFlow to install version " + state.next + "?",
          detail:
            "LumaFlow will close and reopen. Your decks and settings will be kept.",
          buttons: ["Cancel", "Restart and install"],
          defaultId: 0,
          cancelId: 0,
        }) !== 1
      )
        return true;
      return updates.install();
    }
    case "obs-settings":
      if (a[0] === null) fs.rmSync(obsFile, { force: true });
      else if (a[0]) {
        const { port, password } = a[0];
        if (
          !Number.isInteger(port) ||
          port < 1 ||
          port > 65535 ||
          typeof password !== "string" ||
          !password
        )
          throw Error("Enter a valid OBS port and password.");
        if (!safeStorage.isEncryptionAvailable())
          throw Error("Windows encryption unavailable.");
        const encrypted = safeStorage
          .encryptString(password)
          .toString("base64");
        fs.writeFileSync(obsFile, JSON.stringify({ port, encrypted }));
      }
      return obsSettings();
    case "check-position":
      if (!test) return;
      if (a[0]) {
        const area = screen.getDisplayMatching(w.getBounds()).workArea;
        w.setPosition(area.x + 20, area.y + 60);
      }
      return w.getPosition();
    case "snapshot":
      if (test)
        fs.writeFileSync(
          path.join(app.getPath("userData"), path.basename(a[0]) + ".png"),
          (await w.webContents.capturePage()).resize({ width: 780 }).toPNG(),
        );
      break;
    case "close":
      w.close();
      break;
    case "min":
      w.minimize();
      break;
    case "max":
      w.isMaximized() ? w.unmaximize() : w.maximize();
      break;
    case "size":
      resize(...a);
      break;
    case "pause":
      await drainRecorder();
      break;
    case "end":
      await drainRecorder();
      end();
      break;
    case "record": {
      if (mode !== "record" || !w.isVisible() || rec || test) return false;
      if (
        !g.isRegistered("F8") &&
        (!g.register("F8", () => send("pause")) ||
          !g.register("F9", () => send("stop")))
      ) {
        end();
        return false;
      }
      const child = (rec = spawn(native, ["record", String(process.pid)], {
        windowsHide: true,
      }));
      require("readline")
        .createInterface({ input: child.stdout })
        .on("line", (l) => {
          if (rec === child) send("capture", JSON.parse(l));
        });
      child.on("error", () => send("stop"));
      child.on("exit", () => {
        if (rec === child && !child.draining) {
          rec = null;
          send("stop");
        }
      });
      return true;
    }
    case "web":
      if (!busy || !web) throw Error("No browser workflow is running");
      try {
        return await web.step(a[0]);
      } catch (error) {
        // Avoid saving Playwright call logs (including form values) in history.
        const msg =
          error.name === "TimeoutError"
            ? "Timed out waiting for page or element."
            : error.message.includes("strict mode violation")
              ? "More than one match. Choose a more specific target."
              : error.message.split("\n")[0].slice(0, 200);
        throw Error(msg);
      }
    case "cancel":
      void web?.close();
      dragging?.stdin.end("stop\n");
      break;
    case "busy":
      busy = a[0];
      if (busy) web = new BrowserRun();
      else {
        const old = web;
        web = null;
        await old?.close();
      }
      break;
    case "keys": {
      g.unregisterAll();
      let failed = [];
      let stopKey = ["F12", "Ctrl+Shift+F11", "Ctrl+Alt+F10"].find((key) =>
        g.register(key, () => send("stop")),
      );
      send("shortcut", stopKey || "");
      if (!stopKey) failed.push("Emergency stop");
      for (let [id, key] of a[0])
        try {
          if (
            !/^(Control|Ctrl|Alt|Shift)\+((Control|Ctrl|Alt|Shift)\+)*[A-Z0-9]$/i.test(
              key,
            ) ||
            !g.register(key, () => send("run", id))
          )
            failed.push(key);
        } catch {
          failed.push(key);
        }
      return failed;
    }
    case "windows":
    case "pick-window": {
      const pick = op === "pick-window";
      if (pick) w.hide();
      try {
        return await new Promise((resolve, reject) => {
          const child = execFile(
            native,
            [pick ? "Pick" : "Windows"],
            { windowsHide: true, timeout: pick ? 23000 : 6000 },
            (err, out, msg) => {
              if (err) return reject(Error(msg || "Could not inspect windows"));
              try {
                resolve(JSON.parse(out));
              } catch (e) {
                reject(e);
              }
            },
          );
          child.stdin.on("error", () => {});
          child.stdin.end(JSON.stringify(a[0] || {}) + "\n");
        });
      } finally {
        if (pick && !w.isDestroyed()) w.show();
      }
    }
    case "pick":
      return (
        await dialog.showOpenDialog(w, {
          properties: ["openFile"],
          filters: [{ name: "Applications", extensions: ["exe"] }],
        })
      ).filePaths[0];
    case "background":
    case "action": {
      let { type, value = "", app: target = "" } = a[0];
      if (instanceTest && type === "Close" && !testPids.has(a[0].window?.pid))
        throw Error("Refusing to close a non-test window");
      const background = op === "background";
      const query = ["If open", "If minimized"].includes(type);
      if (
        background &&
        !query &&
        type !== "Keys" &&
        (!["Click", "Text", "Scroll"].includes(type) || !a[0].selector)
      )
        throw Error("Unsupported background step");
      if (type === "Launch") {
        if (
          (test && !(instanceTest && ["notepad", "mspaint"].includes(value))) ||
          !(
            /^(notepad|calc|mspaint|explorer|charmap|taskmgr|snippingtool|osk|magnify|winver|msinfo32|control|mstsc)(\.exe)?$/i.test(
              value,
            ) ||
            (path.isAbsolute(value) && /\.exe$/i.test(value))
          )
        )
          throw Error("Choose an executable with Browse");
        return new Promise((ok, no) => {
          let child = spawn(value, [], { stdio: "ignore", detached: true });
          child.once("error", no);
          child.once("spawn", () => {
            child.unref();
            if (instanceTest) testPids.add(child.pid);
            ok(child.pid);
          });
        });
      }
      if (
        ![
          "If open",
          "If minimized",
          "Focus",
          "Scroll",
          "Drag",
          "Click",
          "Keys",
          "Text",
          "Maximize",
          "Minimize",
          "Restore",
          "Close",
        ].includes(type)
      )
        throw Error("Invalid action");
      const obs =
        background &&
        /^obs64$/i.test(target) &&
        (type === "Keys" ||
          (type === "Click" &&
            a[0].selector?.Class === "QPushButton" &&
            (!a[0].selector.Label || a[0].selector.Label === "Transition")))
          ? obsSettings(true)
          : undefined;
      return new Promise((ok, no) => {
        const child = execFile(
          native,
          [
            background && !query ? "Background:" + type : type,
            "--stdin",
            target,
          ],
          {
            windowsHide: true,
            timeout:
              type === "Drag"
                ? 0
                : type === "Close"
                  ? Math.max(8000, (a[0].timeout || 3000) + 2000)
                  : 8000,
          },
          (err, out, msg) => {
            if (dragging === child) dragging = null;
            err ? no(Error(msg || "Action failed")) : ok(out.trim());
          },
        );
        child.stdin.on("error", () => {});
        child.stdin.write(
          JSON.stringify({
            value,
            selector: a[0].selector,
            obs,
            window: a[0].window,
            timeout: a[0].timeout,
          }) + "\n",
        );
        if (type === "Drag") dragging = child;
        else child.stdin.end();
      });
    }
  }
});
app.whenReady().then(async () => {
  if (!test && !app.requestSingleInstanceLock()) return app.quit();
  app.on("second-instance", () => w.show());
  w = new BrowserWindow({
    width: 1280,
    height: 760,
    frame: false,
    backgroundColor: "#181818",
    show: !test,
    webPreferences: {
      preload: path.join(__dirname, "bridge.js"),
      backgroundThrottling: false,
    },
  });
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.on("minimize", () => {
    if (mode === "record") {
      end();
      send("stop");
    }
  });
  w.on("close", (e) => {
    if (
      (busy || mode === "record") &&
      dialog.showMessageBoxSync(w, {
        message: "Stop and exit LumaFlow?",
        buttons: ["Cancel", "Exit"],
      }) === 0
    )
      e.preventDefault();
  });
  w.webContents.on("before-input-event", (e, key) => {
    if (key.key === "F12") {
      e.preventDefault();
      send("stop");
    }
  });
  w.webContents.on("render-process-gone", () => {
    void web?.close();
    end();
    app.exit(1);
  });
  startUpdates();
  await w.loadFile("index.html");
  if (test)
    try {
      if (app.isPackaged) {
        require("./updates");
        require("electron-updater");
        fs.accessSync(path.join(process.resourcesPath, "app-update.yml"));
      }
      console.log(
        await w.webContents.executeJavaScript(
          fs.readFileSync(path.join(__dirname, "check.js"), "utf8"),
        ),
      );
      if (!app.isPackaged && process.argv.includes("--live-web"))
        console.log(
          await w.webContents.executeJavaScript(
            fs.readFileSync(path.join(__dirname, "web-check.js"), "utf8"),
          ),
        );
      if (instanceTest)
        console.log(
          await w.webContents.executeJavaScript(
            fs.readFileSync(path.join(__dirname, "instance-check.js"), "utf8"),
          ),
        );
      app.exit(0);
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  void web?.close();
  end();
  g.unregisterAll();
});
