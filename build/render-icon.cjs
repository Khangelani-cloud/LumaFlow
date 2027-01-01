const { app, BrowserWindow } = require("electron"),
  fs = require("fs");
app.commandLine.appendSwitch("force-device-scale-factor", "1");
app.whenReady().then(async () => {
  const w = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    transparent: true,
    frame: false,
  });
  const logo = fs
    .readFileSync("ui.js", "utf8")
    .match(/<b class="logo">.*?<\/b>/)[0];
  const css = fs.readFileSync("style.css", "utf8").match(/\.logo \{[^}]+\}/)[0];
  const html =
    "<style>body{margin:0}" +
    css +
    ".logo{width:512px;height:512px}</style>" +
    logo;
  await w.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  const bitmap = await w.webContents.capturePage();
  fs.writeFileSync("build/icon.png", bitmap.toPNG());
  app.quit();
});
