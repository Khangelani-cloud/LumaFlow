// Interactive Windows integration test. No user documents or existing apps are targeted.
const { spawn, execFileSync } = require("child_process"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  assert = require("assert");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "LumaTest-"));
const native = path.resolve("Native/bin/Release/net8.0-windows/Native.exe");
const wait = (n) => new Promise((r) => setTimeout(r, n));
const apps = [],
  captured = [];
let recorder;
async function action(type, value, app) {
  if (type === "Drag") {
    await new Promise((resolve, reject) => {
      const child = spawn(native, [type, "--stdin", app]);
      child.stderr.pipe(process.stderr);
      child.stdin.write(JSON.stringify(value) + "\n");
      child.on("exit", (code) =>
        code ? reject(Error("drag failed")) : resolve(),
      );
    });
  } else
    execFileSync(native, [type, "--stdin", app], {
      input: JSON.stringify(value) + "\n",
      timeout: 5000,
    });
  await wait(120);
}
async function test() {
  const names = ["LFEditor", "LFCanvas"].map((n) => n + process.pid);
  for (let i = 0; i < 2; i++) {
    const name = names[i],
      file = path.join(dir, name + ".exe"),
      log = file + ".log",
      x = 80 + i * 400;
    execFileSync("C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe", [
      "/nologo",
      "/target:winexe",
      "/out:" + file,
      "TestWindow.cs",
    ]);
    let child = spawn(file, [String(x), i ? "rich" : "editor", log]);
    apps.push(child);
    for (let n = 0; n < 40 && !fs.existsSync(log); n++) await wait(100);
    assert(fs.existsSync(log), "Window did not open");
    if (process.argv.includes("--close-only")) {
      await verifyClose(name, log, child);
      continue;
    }
    if (!i) {
      recorder = spawn(native, ["record", String(process.pid)]);
      recorder.stderr.pipe(process.stderr);
      require("readline")
        .createInterface({ input: recorder.stdout })
        .on("line", (line) => {
          const a = JSON.parse(line);
          if (names.includes(a.app)) captured.push(a);
        });
      await wait(500);
    }
    await action("Focus", name, "");
    await action("Click", x + 50 + ",260,left", name);
    await action("Text", "Luma42 +{é} 中文", name);
    await action("Scroll", x + 50 + ",260,-120,vertical", name);
    await action(
      "Drag",
      "left:" +
        JSON.stringify([
          [x + 50, 260, 0],
          [x + 90, 265, 65],
          [x + 150, 260, 160],
        ]),
      name,
    );
  }
  if (process.argv.includes("--close-only")) return;
  await wait(250);
  recorder.kill();
  for (const name of names) {
    const log = path.join(dir, name + ".exe.log");
    const recorded = captured.filter((a) => a.app === name);
    console.log(
      name,
      recorded.map((a) => a.type),
    );
    assert.deepStrictEqual(
      recorded.map((a) => a.type),
      ["Click", "Scroll", "Drag"],
    );
    const before = fs.readFileSync(log, "utf8");
    assert(before.includes("text Luma42 +{é} 中文"));
    await action("Focus", name, "");
    for (const a of recorded) {
      assert(a.selector, "Missing " + a.type + " selector");
      await action(a.type, a, name);
    }
    const events = (s) =>
      s.split("\n").filter((x) => /^(down|up|scroll)/.test(x));
    const original = events(before),
      replay = events(fs.readFileSync(log, "utf8").slice(before.length));
    console.log(original, replay);
    assert(original.includes("scroll -120") && original.length === 5);
    assert.deepStrictEqual(original, replay);
    await action("Keys", "^a", name);
    assert(
      fs.readFileSync(log, "utf8").includes("ctrl+a"),
      "shortcut not received",
    );
    await action("Text", "Replay +{é} 中文", name);
    assert(fs.readFileSync(log, "utf8").includes("text Replay +{é} 中文"));
    const cancel = spawn(native, ["Drag", "--stdin", name]);
    const x = name === names[0] ? 130 : 530;
    const exited = new Promise((resolve) => cancel.on("exit", resolve));
    cancel.stdin.write(
      JSON.stringify(
        "left:" +
          JSON.stringify([
            [x, 260, 0],
            [x + 90, 260, 5000],
          ]),
      ) + "\n",
    );
    await wait(500);
    cancel.stdin.end("stop\n");
    assert.equal(await exited, 1);
    await wait(100);
    assert(
      fs.readFileSync(log, "utf8").trim().endsWith("up 40"),
      "cancel must release mouse",
    );
    await verifyClose(name, log, apps[names.indexOf(name)]);
    console.log(
      "Literal Unicode, Ctrl+A, cancellation and normal close verified",
    );
  }
}
async function verifyClose(name, log, original) {
  const twinLog = log + ".second";
  const twin = spawn(path.join(dir, name + ".exe"), ["50", "editor", twinLog]);
  apps.push(twin);
  try {
    for (let i = 0; i < 40 && !fs.existsSync(twinLog); i++) await wait(100);
    assert(fs.existsSync(twinLog));
    assert.throws(
      () => execFileSync(native, ["Close", name, ""], { stdio: "pipe" }),
      /Found 2/,
    );
    assert.equal(twin.exitCode, null);
  } finally {
    twin.kill();
    await wait(300);
  }
  await action("Close", name + ".exe", "");
  assert.equal(original.exitCode, 0, "normal window close");
  console.log(name, "duplicate blocked and single window closed");
}
test()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    recorder?.kill();
    for (const app of apps) app.kill();
  });
