// Shared by Studio previews and playback. Handles and process IDs alone are not durable identifiers.
const windowActions = [
  "Find Window",
  "Focus",
  "Minimize",
  "Maximize",
  "Restore",
  "Close",
  "If open",
  "If minimized",
];
const windowKey = (w) => [w.handle, w.pid, w.started, w.kind].join("/");
const processName = (name) =>
  name
    .trim()
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.exe$/i, "");
function windowQuery(step, rule = step.rule || {}) {
  const app = processName(step.app || step.value);
  if (!app) throw Error("Enter a process name");
  return {
    app,
    title: rule.title || "",
    match: rule.match || "Exact",
    kind: rule.kind || "",
    path: rule.path || "",
    pid: rule.pid || 0,
    handle: rule.handle || 0,
  };
}
function chooseMatches(list, rule = {}, refs = new Map()) {
  if (rule.mode === "This session" && !rule.identity) return [];
  if (rule.identity)
    list = list.filter((w) => windowKey(w) === windowKey(rule.identity));
  switch (rule.mode) {
    case "Reference":
      return list.filter(
        (w) =>
          refs.has(rule.ref) && windowKey(w) === windowKey(refs.get(rule.ref)),
      );
    case "Active":
      return list.filter((w) => w.active);
    case "Newest":
    case "Oldest": {
      const when =
        rule.mode === "Newest" ? list.at(-1)?.started : list[0]?.started;
      // Multiple windows in the same process have no reliable creation order.
      return list.filter((w) => w.started === when);
    }
    case "Instance number":
      return list.slice(rule.number - 1, rule.number);
    default:
      return list;
  }
}
function recordedRule(w) {
  if (w.duplicate)
    return { mode: "This session", identity: w, kind: w.kind, path: w.path };
  return {
    mode: "Unique",
    match: "Exact",
    title: w.title,
    kind: w.kind,
    path: w.path,
  };
}
function failureDefault(s) {
  return s.type === "Close" ? "Warn and continue" : "Stop";
}
function createRunner(job, call, wait, ask) {
  const refs = new Map();
  const checked = () => {
    if (job.stop) throw Error("Stopped");
  };
  const warn = (s, msg) =>
    job.warnings.push("Step " + (job.index + 1) + " · " + s.type + " · " + msg);
  const snapshot = (s) => call("windows", windowQuery(s));
  async function launch(s) {
    if (!s.bind) return call("action", s);
    refs.delete(s.bind);
    const existing = new Set((await snapshot(s)).map(windowKey));
    checked();
    const pid = await call("action", s);
    const until = Date.now() + (s.timeout || 5000);
    do {
      await wait(140);
      checked();
      const fresh = (await snapshot(s)).filter(
        (w) => !existing.has(windowKey(w)),
      );
      const own = fresh.filter((w) => w.pid === pid);
      if (own.length === 1) {
        refs.set(s.bind, own[0]);
        return;
      }
      if (fresh.length === 1 && s.allowReuse) {
        refs.set(s.bind, fresh[0]);
        return;
      }
    } while (Date.now() < until);
    throw Error(
      "No unique new window for " +
        s.bind +
        ". The app may have reused a window.",
    );
  }
  async function resolve(s) {
    const rule = s.rule || {};
    if (rule.mode === "Reference" && !refs.has(rule.ref))
      throw Error("Reference unavailable: " + rule.ref);
    const matches = chooseMatches(await snapshot(s), rule, refs);
    checked();
    if (s.type === "If open") return matches.length ? "yes" : "no";
    if (s.type === "If minimized")
      return matches.some((w) => w.minimized) ? "yes" : "no";
    if (!matches.length) {
      if (
        s.type === "Close" &&
        (!s.missing || s.missing === "Continue") &&
        !["Retry", "Wait until available"].includes(s.failure)
      )
        return [];
      throw Error("No matching window.");
    }
    if (matches.length > 1) {
      if (rule.mode === "All matches" && s.type === "Close") return matches;
      if (s.multiple === "Skip") return [];
      if (s.multiple === "Stop")
        throw Object.assign(Error("Ambiguous window selection."), {
          fatal: true,
        });
      if (s.multiple === "Ask" || s.failure === "Ask") {
        const selected = await ask(s, matches);
        checked();
        if (selected) return [selected];
        throw Error("No window selected.");
      }
      throw Error(matches.length + " matching windows. Nothing selected.");
    }
    return matches;
  }
  async function attempt(s) {
    checked();
    if (s.type === "Wait") return wait(Number(s.value));
    if (s.skip) return;
    if (s.type === "Launch") return launch(s);
    if (isWeb(s.type)) {
      const r = await call("web", s);
      if (s.type === "Web read" && job.output.length < 10) job.output.push(r);
      return r;
    }
    if (s.type === "Find Window") refs.delete(s.bind);
    const windows = await resolve(s);
    if (typeof windows === "string") return windows;
    if (s.type === "Find Window") {
      if (windows.length) refs.set(s.bind, windows[0]);
      return;
    }
    for (const window of windows) {
      await wait(0);
      checked();
      const action = { ...s, window };
      if (inputStep(s.type)) action.app = window.app;
      else action.value = window.app;
      try {
        await call(job.background ? "background" : "action", action);
      } catch (error) {
        if (/OBS (transition|shortcut) sent but unconfirmed/.test(error.message))
          error.dispatched = true;
        if (s.type === "Close") {
          error.dispatched = true;
          if (
            windows.length > 1 &&
            (!s.failure || s.failure === "Warn and continue")
          ) {
            warn(s, error.message);
            continue;
          }
        }
        throw error;
      }
    }
  }
  async function execute(s) {
    if (!s) return;
    await wait(0);
    checked();
    const policy = s.failure || failureDefault(s);
    const deadline = Date.now() + (s.timeout || 3000);
    let tries = 0,
      result;
    while (true) {
      try {
        result = await attempt(s);
        break;
      } catch (e) {
        checked();
        if (e.fatal) throw e;
        const message = e.message.replace(
          /^Error invoking remote method .*?: Error: /,
          "",
        );
        const repeat = policy === "Retry" && tries++ < (s.retries ?? 2);
        const waiting =
          policy === "Wait until available" && Date.now() < deadline;
        // Never duplicate a launch or re-resolve a close against another window after dispatch.
        if (
          (repeat || waiting) &&
          s.type !== "Launch" &&
          !e.dispatched &&
          (s.type !== "Close" ||
            /No matching window|matching windows\./.test(message))
        ) {
          await wait(350);
          continue;
        }
        if (policy === "Stop") throw e;
        if (policy === "Ask" && !message.includes("No window selected")) {
          const decision = await ask(
            s,
            [],
            message,
            !e.dispatched && s.type !== "Launch",
          );
          if (decision === "retry" && !e.dispatched && s.type !== "Launch")
            continue;
          if (decision !== "skip") throw e;
        }
        if (policy !== "Skip") warn(s, message);
        if (policy === "Recovery" && s.recovery) await execute(s.recovery);
        return;
      }
    }
    if (cond(s)) await execute(result === "yes" ? s.yes : s.no);
  }
  return execute;
}
