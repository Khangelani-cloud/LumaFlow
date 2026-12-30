const { BrowserRun } = require("./browser");
let web;
const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut: g,
  dialog,
  screen,
} = require("electron");
const { spawn, execFile } = require("child_process"),
  path = require("path"),
  fs = require("fs");
const test = process.argv.includes("--check");
if (test)
  app.setPath(
    "userData",
    fs.mkdtempSync(path.join(app.getPath("temp"), "lf-")),
  );
const native = path.join(
  __dirname,
  "Native/bin/Release/net8.0-windows/Native.exe",
);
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
function resize(m, width, height, top = true, opacity = 1) {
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
    let a = screen.getDisplayMatching(w.getBounds()).workArea;
    width = Math.min(width, a.width);
    w.setBounds({
      x: a.x + Math.floor((a.width - width) / 2),
      y: a.y + 16,
      width,
      height: Math.min(height, a.height),
    });
  }
  mode = m;
}
ipcMain.handle("control", async (e, op, ...a) => {
  switch (op) {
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
      const background = op === "background";
      const query = ["If open", "If minimized"].includes(type);
      if (
        background &&
        !query &&
        (!["Click", "Text", "Scroll"].includes(type) || !a[0].selector)
      )
        throw Error("Unsupported background step");
      if (type === "Launch") {
        if (
          test ||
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
            ok();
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
        ].includes(type)
      )
        throw Error("Invalid action");
      return new Promise((ok, no) => {
        const child = execFile(
          native,
          [
            background && !query ? "Background:" + type : type,
            "--stdin",
            target,
          ],
          { windowsHide: true, timeout: type === "Drag" ? 0 : 8000 },
          (err, out, msg) => {
            if (dragging === child) dragging = null;
            err ? no(Error(msg || "Action failed")) : ok(out.trim());
          },
        );
        child.stdin.on("error", () => {});
        child.stdin.write(
          JSON.stringify(
            a[0].selector ? { value, selector: a[0].selector } : value,
          ) + "\n",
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
  await w.loadFile("index.html");
  if (test)
    try {
      console.log(
        await w.webContents.executeJavaScript(
          fs.readFileSync("check.js", "utf8"),
        ),
      );
      if (process.argv.includes("--live-web"))
        console.log(
          await w.webContents.executeJavaScript(
            fs.readFileSync("web-check.js", "utf8"),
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
