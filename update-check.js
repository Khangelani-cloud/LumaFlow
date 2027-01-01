// Exercise the Windows downloader. Never launch an installer.
const { app } = require("electron");
const { createServer } = require("node:http");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(app.getPath("temp"), "lf-update-"));
app.setPath("userData", dir);
const useBuild = process.argv.includes("--package");
const live = process.argv.includes("--live");
const from = process.argv.indexOf("--from");
const resources = from < 0 ? null : path.resolve(process.argv[from + 1]);
const archive = resources && path.join(resources, "app.asar");
if (live && (!useBuild || !archive))
  throw Error("--live requires --package and --from <resources>");
const { NsisUpdater } = require(
  archive
    ? path.join(archive, "node_modules/electron-updater")
    : "electron-updater",
);
const { createUpdates } = require(
  archive ? path.join(archive, "updates.js") : "./updates",
);
const previous = archive
  ? require(path.join(archive, "package.json")).version
  : "0.1.1";
if (useBuild) app.setVersion(previous);
const payload = Buffer.alloc(65536, 65);
const version = useBuild ? require("./package.json").version : "999.1.1";
const name = "LumaFlow-Setup-" + version + "-x64.exe";
const sha512 = createHash("sha512").update(payload).digest("base64");
let tag = "v" + version;
const config = path.join(dir, "app-update.yml");
const manifest = {
  version,
  files: [{ url: name, sha512, size: payload.length }],
  path: name,
  sha512,
};
let corrupt = true;
const server = createServer((req, res) => {
  const pathname = req.url.split("?")[0];
  if (useBuild && (pathname === "/latest.yml" || pathname === "/" + name)) {
    const file = path.join(__dirname, "dist", pathname.slice(1));
    res.setHeader("Content-Length", fs.statSync(file).size);
    return fs.createReadStream(file).pipe(res);
  }
  if (pathname === "/latest.yml") return res.end(JSON.stringify(manifest));
  if (pathname !== "/" + name) {
    res.writeHead(404);
    return res.end();
  }
  const body = Buffer.from(payload);
  if (corrupt) body[0] = 0;
  res.setHeader("Content-Length", body.length);
  res.end(body);
});
async function run() {
  if (!live)
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const updater = new NsisUpdater();
  updater.forceDevUpdateConfig = true;
  updater.logger = null;
  updater.updateConfigPath = resources
    ? path.join(resources, "app-update.yml")
    : config;
  Object.defineProperty(updater.app, "baseCachePath", { value: dir });
  fs.writeFileSync(config, "updaterCacheDirName: cache\n");
  const setFeed = updater.setFeedURL.bind(updater);
  updater.setFeedURL = ({ url }) => {
    assert.equal(
      url,
      "https://github.com/Khangelani-cloud/LumaFlow/releases/download/v" +
        version +
        "/",
    );
    if (live) return setFeed({ provider: "generic", url });
    setFeed({
      provider: "generic",
      url: "http://127.0.0.1:" + server.address().port + "/",
    });
  };
  const events = [];
  let active = false,
    installed = false,
    opened;
  updater.quitAndInstall = (silent, relaunch) => {
    installed = silent && relaunch;
  };
  const options = {
    version: previous,
    portable: false,
    automatic: true,
    updater,
    notify: (s) => {
      if (useBuild && events.at(-1) !== s.phase) console.log(s.phase);
      events.push(s.phase);
    },
    busy: () => active,
    latest: live ? undefined : async () => tag,
    open: (url) => {
      opened = url;
    },
  };
  const updates = createUpdates(options);
  assert.equal(updater.autoInstallOnAppQuit, false);
  if (useBuild) {
    console.log(
      "Testing",
      previous,
      "→",
      version,
      live ? "from GitHub" : "on loopback",
    );
    updater.on("error", (err) =>
      console.log("Updater error", err.code || err.name),
    );
    await updates.check();
    assert.equal(updates.status().phase, "ready");
    assert.equal(updates.status().next, version);
    assert.ok(events.includes("downloading"));
    const sha256 = async (file) => {
      const hash = createHash("sha256");
      for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
      return hash.digest("hex");
    };
    assert.equal(
      await sha256(updater.installerPath),
      await sha256(path.join(__dirname, "dist", name)),
    );
    active = true;
    assert.equal(await updates.install(), false);
    assert.equal(installed, false);
    active = false;
    assert.equal(await updates.install(), true);
    assert.equal(installed, true);
    fs.unlinkSync(updater.installerPath);
    console.log(
      "Verified installer, manifest, busy guard and restart request. Installation simulated.",
    );
    return;
  }
  await updates.check();
  assert.equal(updates.status().phase, "error", "damaged download");
  corrupt = false;
  await Promise.all([updates.check(), updates.check()]);
  assert.equal(updates.status().phase, "ready");
  assert.equal(events.filter((x) => x === "checking").length, 2);
  assert.equal(installed, false);
  updates.setAutomatic(false);
  assert.equal(updates.status().automatic, false);
  active = true;
  assert.equal(await updates.install(), false);
  active = false;
  fs.appendFileSync(updater.installerPath, "changed after download");
  assert.equal(await updates.install(), false);
  assert.equal(installed, false);
  assert.equal(updates.status().phase, "error");
  fs.writeFileSync(updater.installerPath, payload);
  await updates.check();
  assert.equal(await updates.install(), true);
  assert.equal(installed, true);
  const portable = createUpdates({ ...options, portable: true, updater: null });
  await portable.check();
  await portable.install();
  assert.equal(
    opened,
    "https://github.com/Khangelani-cloud/LumaFlow/releases/download/v999.1.1/LumaFlow-Portable-999.1.1-x64.exe",
  );
  tag = "v0.1.0";
  await portable.check();
  assert.equal(portable.status().phase, "current");
  tag = "v999.1.1-beta";
  await portable.check();
  assert.equal(portable.status().phase, "error");
  console.log(
    "Passed update download, integrity, retry, concurrent checks, busy guard, restart request, portable and version checks",
  );
}
app
  .whenReady()
  .then(run)
  .then(
    () => app.exit(0),
    (err) => {
      console.error(err);
      app.exit(1);
    },
  );
