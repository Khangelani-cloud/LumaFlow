const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");
const semver = require("semver");

const repo = "Khangelani-cloud/LumaFlow";
const releases = "https://github.com/" + repo + "/releases";
async function latestRelease() {
  // GitHub's stable release redirect works without credentials or a shared API quota.
  const result = await fetch(releases + "/latest", {
    method: "HEAD",
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
  });
  const location = result.headers.get("location");
  const prefix = releases + "/tag/";
  if (result.status !== 302 || !location?.startsWith(prefix))
    throw Error("Unexpected release redirect");
  return location.slice(prefix.length);
}

async function verify(file, expected) {
  const hash = createHash("sha512");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  if (hash.digest("base64") !== expected) throw Error("Checksum mismatch");
}

function createUpdates({
  version,
  portable,
  updater,
  notify,
  busy,
  open,
  automatic,
  latest = latestRelease,
}) {
  let state = { version, portable, automatic, phase: "idle" };
  let pending;
  function report(phase, extra = {}) {
    state = { version, portable, automatic, phase, ...extra };
    notify(state);
  }
  if (updater) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.disableWebInstaller = true;
    updater.disableDifferentialDownload = true;
    updater.on("download-progress", ({ percent }) => {
      if (state.phase === "downloading")
        report("downloading", {
          next: state.next,
          percent: Math.floor(percent),
        });
    });
    updater.on("error", () => {
      // Check and download errors also reject their promises.
      if (state.phase === "installing") report("error");
    });
  }
  async function check() {
    if (!["idle", "current", "error", "portable"].includes(state.phase)) return;
    report("checking");
    try {
      const tag = await latest();
      if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error("Invalid release");
      const next = tag.slice(1);
      if (!semver.gt(next, version)) return report("current");
      const name =
        "LumaFlow-" +
        (portable ? "Portable" : "Setup") +
        "-" +
        next +
        "-x64.exe";
      const base = releases + "/download/" + tag + "/";
      if (portable) {
        pending = { url: base + name };
        return report("portable", { next });
      }
      // Pin the manifest and installer to the same version, even during a release.
      updater.setFeedURL({ provider: "generic", url: base });
      const result = await updater.checkForUpdates();
      const info = result?.updateInfo;
      if (
        !result?.isUpdateAvailable ||
        info.version !== next ||
        info.files?.length !== 1 ||
        info.files[0].url !== name ||
        !/^[A-Za-z0-9+/]{86}==$/.test(info.files[0].sha512) ||
        info.packages
      )
        throw Error("Mismatched release metadata");
      report("downloading", { next, percent: 0 });
      const [file] = await updater.downloadUpdate();
      const digest = info.files[0].sha512;
      await verify(file, digest);
      pending = { file, digest };
      report("ready", { next });
    } catch {
      report("error");
    }
  }
  async function install() {
    if (busy()) return false;
    if (state.phase === "portable") {
      await open(pending.url);
      return true;
    }
    if (state.phase !== "ready") return false;
    const next = state.next;
    report("verifying", { next });
    try {
      await verify(pending.file, pending.digest);
      if (busy()) {
        report("ready", { next });
        return false;
      }
      report("installing", { next });
      updater.quitAndInstall(true, true);
      return true;
    } catch {
      report("error");
      return false;
    }
  }
  return {
    check,
    install,
    status: () => state,
    setAutomatic(value) {
      automatic = value;
      state = { ...state, automatic };
      notify(state);
    },
  };
}
module.exports = { createUpdates, latestRelease };
