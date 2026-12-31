(async () => {
  const passed = [];
  const check = (ok, why) => {
    if (!ok) throw Error(why);
  };
  for (const value of ["notepad", "mspaint"]) {
    const list = (extra = {}) => call("windows", { app: value, ...extra });
    if ((await list()).length)
      throw Error(
        "Close existing " + value + " windows before this opt-in test.",
      );
    const windows = [];
    const action = (type, rule) => ({ type, value, rule });
    const ref = (name) => ({ mode: "Reference", ref: name });
    const launch = (bind) => ({ ...action("Launch"), bind, timeout: 8000 });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const job = { index: 0, output: [], warnings: [] };
    const execute = createRunner(job, call, wait, () => {
      throw Error("unexpected ambiguity");
    });
    try {
      await execute(launch("first"));
      const first = (await list())[0];
      windows.push(first);
      await execute(launch("second"));
      const pair = await list();
      check(
        pair.length === 2,
        "Expected two " + value + " windows, got " + pair.length,
      );
      const second = pair.find((w) => windowKey(w) !== windowKey(first));
      windows.push(second);
      check(
        chooseMatches(pair, { mode: "Active" }).length <= 1,
        "active target",
      );
      check(
        chooseMatches(pair, { mode: "Oldest" })[0].pid === first.pid,
        "oldest",
      );
      check(
        chooseMatches(pair, { mode: "Newest" })[0].pid === second.pid,
        "newest",
      );
      check(
        chooseMatches(pair, { mode: "Instance number", number: 1 })[0].pid ===
          first.pid,
        "first instance",
      );
      check(
        (await list({ title: first.title, match: "Exact", pid: first.pid }))
          .length === 1,
        "title and PID",
      );
      check(
        (
          await list({
            title: first.title.slice(0, 3) + "*",
            match: "Wildcard",
          })
        ).length === 2,
        "wildcard",
      );
      check(
        (await list({ title: "^.+", match: "Regex", handle: second.handle }))
          .length === 1,
        "regex and handle",
      );
      await run({
        name: "ambiguity",
        steps: [action("Close"), action("Minimize", { pid: second.pid })],
      });
      const history = db.history[0];
      check(
        history.result === "Completed with warnings" &&
          history.warnings.length === 1,
        "expected warning: " + history.result,
      );
      await wait(250);
      check(
        (await list()).length === 2 &&
          (await list({ pid: second.pid }))[0].minimized,
        "continuation failed",
      );
      await execute({
        ...action("If minimized", ref("second")),
        yes: action("Restore", ref("second")),
      });
      await wait(200);
      check(
        !(await list({ pid: second.pid }))[0].minimized,
        "restore via condition",
      );
      await execute({
        ...action("Find Window", { pid: first.pid }),
        bind: "chosen",
      });
      await execute(action("Close", ref("chosen")));
      check(
        (await list()).length === 1 && (await list())[0].pid === second.pid,
        "incorrect Find Window closure",
      );
      await execute(action("Close", ref("first")));
      check((await list()).length === 1, "stale reference closed the survivor");
      await execute(action("Close", ref("second")));
      check(!(await list()).length, "launch reference failed: " + job.warnings);
      await execute(action("Close"));
      check(!job.warnings.length, "already closed should continue");
      passed.push(value + " passed");
    } finally {
      for (const w of windows)
        if ((await list()).some((x) => windowKey(x) === windowKey(w)))
          await call("action", { type: "Close", value, window: w });
    }
  }
  return passed.join(", ");
})();
