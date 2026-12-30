// A single disposable, sandboxed Edge instance per workflow run.
function website(value) {
  let url;
  try {
    url = new URL(value);
  } catch {}
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Use an HTTP or HTTPS URL without embedded credentials.");
  return url.href;
}
function locate(page, value) {
  const target = value.trim();
  if (!target) throw Error("Missing page target");
  if (target.startsWith("text:"))
    return page.getByText(target.slice(5).trim(), { exact: true });
  if (target.startsWith("label:"))
    return page.getByLabel(target.slice(6).trim(), { exact: true });
  if (target.startsWith("placeholder:"))
    return page.getByPlaceholder(target.slice(12).trim(), { exact: true });
  return page.locator("css=" + target);
}
class BrowserRun {
  async create() {
    const { chromium } = require("playwright-core");
    this.browser = await chromium.launch({
      channel: "msedge",
      headless: true,
      chromiumSandbox: true,
      timeout: 15000,
    });
    if (this.stopped) throw Error("Stopped");
    const context = await this.browser.newContext({
      acceptDownloads: false,
      serviceWorkers: "block",
      viewport: { width: 1440, height: 900 },
    });
    context.setDefaultTimeout(10000);
    context.setDefaultNavigationTimeout(20000);
    this.page = await context.newPage();
    this.page.on("popup", (page) => page.close().catch(() => {}));
    this.page.on("dialog", (dialog) => dialog.dismiss().catch(() => {}));
  }
  async step({ type, value, argument }) {
    if (this.stopped) throw Error("Stopped");
    if (type === "Web open") {
      const url = website(value);
      if (!this.starting) this.starting = this.create();
      try {
        await this.starting;
      } catch {
        throw Error(
          "Could not start headless Microsoft Edge. Check that Edge is installed.",
        );
      }
      if (this.stopped) throw Error("Stopped");
      const response = await this.page.goto(url, {
        waitUntil: "domcontentloaded",
      });
      if (!response || response.status() >= 400)
        throw Error(
          "Page load failed (HTTP " + (response?.status() || "unknown") + ").",
        );
      return;
    }
    if (!this.page) throw Error("Add Web open before browser actions.");
    const target = locate(this.page, value);
    switch (type) {
      case "Web wait":
        await target.waitFor({ state: "visible" });
        break;
      case "Web click":
        await target.click();
        break;
      case "Web fill":
        if (
          await target.evaluate((e) =>
            e.matches("input[type=password],input[type=file]"),
          )
        )
          throw Error("Do not store passwords or files in workflow steps.");
        await target.fill(argument);
        break;
      case "Web select":
        await target.selectOption({ label: argument });
        break;
      case "Web press":
        await target.press(argument);
        break;
      case "Web scroll":
        await target.scrollIntoViewIfNeeded();
        break;
      case "Web read":
        return (await target.innerText()).trim().slice(0, 1000);
      case "If web visible":
        return (await target.isVisible()) ? "yes" : "no";
      default:
        throw Error("Unknown browser action");
    }
  }
  close() {
    this.stopped = true;
    return (this.closing ??= (async () => {
      if (this.starting && !this.browser) await this.starting.catch(() => {});
      await this.browser?.close().catch(() => {});
    })());
  }
}
module.exports = { BrowserRun, website };
