(async () => {
  async function snap(name) {
    await new Promise((r) => setTimeout(r, 250));
    await call("snapshot", name);
  }
  function check(v, msg) {
    if (!v) throw Error(msg);
  }
  function click(t) {
    let x = [...document.querySelectorAll("button")].find(
      (b) => b.innerText.trim() === t,
    );
    check(x, t);
    x.click();
  }
  await snap("welcomeTest");
  check(page === "Welcome", "welcome");
  click("Explore a sample deck");
  check($(".tile"), "dashboard");
  const tileBounds = $(".tile").getBoundingClientRect();
  check(
    Math.abs(tileBounds.width - tileBounds.height) < 1,
    "square deck tiles",
  );
  await snap("dashTest");
  editDeck();
  check($(".wide"), "deck");
  await snap("deckTest");
  click("Done");
  buttonEdit(D().items[0]);
  check(modal.open, "button");
  $("#bn").focus();
  await snap("buttonTest");
  modal.querySelectorAll(".swatch")[1].click();
  check(
    $(".swatch[aria-pressed=true]")?.title === "Color " + colors[1],
    "selected color",
  );
  modal.close();
  studio();
  step(null, "Wait");
  $("#val").value = "10";
  click("Save");
  check(current.steps.length === 2, "save");
  click("Advanced");
  check($(".dots"), "advanced");
  await snap("studioTest");
  const a = {
    type: "If open",
    value: "NoSuchProcessLuma",
    no: { type: "Wait", value: "2" },
  };
  check((await call("action", a)) === "no", "native condition");
  let blocked = false;
  try {
    await call("action", { type: "Text", value: "", app: "NoSuchProcessLuma" });
  } catch {
    blocked = true;
  }
  check(blocked, "foreground guard");
  await run({ name: "Test", steps: [a] });
  check(runHistory[0].result === "Completed", "playback");
  nav("Activity");
  check($(".log"), "activity");
  check($(".log .success"), "completed status");
  save();
  check(
    !Object.hasOwn(JSON.parse(localStorage.luma), "history"),
    "activity excluded from saved profile",
  );
  await snap("activityTest");
  $("aside").hidden = true;
  nav("Settings");
  check($(".panel"), "settings");
  const stored = localStorage.luma;
  click("Clear run history");
  nav("Activity");
  check(
    !$(".log") && !runHistory.length && localStorage.luma === stored,
    "clear only session history",
  );
  nav("Settings");
  await snap("settingsTest");
  const status = await call("update-status");
  check(
    status.phase === "disabled" && $("#updateControls").hidden,
    "no online checks in tests",
  );
  const update = { version: "0.1.1", next: "0.1.2", automatic: true };
  handleEvent("updates", { ...update, phase: "downloading", percent: 37 });
  check(
    $("#updateProgress").value === 37 && $("#checkUpdates").disabled,
    "update progress",
  );
  handleEvent("updates", { ...update, phase: "ready" });
  check(
    !$(".update-badge").hidden &&
      $("#checkUpdates").textContent.includes("Restart"),
    "restart offered",
  );
  handleEvent("updates", { ...update, phase: "portable", portable: true });
  check(
    $("#checkUpdates").textContent === "Download portable",
    "portable link",
  );
  handleEvent("updates", status);
  await configureObs();
  check(
    $("#obsPort").value === "4455" && $("#obsPassword").type === "password",
    "OBS settings",
  );
  $("#obsPassword").value = "test-only-password";
  click("Save");
  const savedObs = await call("obs-settings");
  check(
    savedObs?.port === 4455 &&
      !savedObs.password &&
      !localStorage.luma.includes("test-only-password"),
    "OBS password isolated",
  );
  check((await call("obs-settings", null)) === null, "forget OBS connection");
  nav("Dashboard");
  $("aside").hidden = true;
  toggleMini();
  check($(".tabs"), "mini");
  check(
    $(".mini-close").getBoundingClientRect().right <= innerWidth,
    "mini controls fit",
  );
  await snap("miniTest");
  function checkGrip() {
    check(
      getComputedStyle($(".mini-close")).webkitAppRegion === "no-drag",
      "Mini Deck close button",
    );
    const grip = $(".mini-grip");
    check(
      grip.getBoundingClientRect().width >= 36 &&
        getComputedStyle(grip).webkitAppRegion === "drag",
      "Mini Deck drag handle",
    );
    check(
      getComputedStyle($(".restore-dashboard")).webkitAppRegion === "no-drag",
      "dashboard clickable",
    );
  }
  checkGrip();
  const moved = await call("check-position", true);
  pick(1);
  check(
    String(await call("check-position")) === String(moved),
    "preserve position across deck changes",
  );
  pick(0);
  const restore = $(".restore-dashboard");
  check(restore && restore.getBoundingClientRect().width > 0, "visible exit");
  restore.click();
  check(!mini && $("header") && page === "Dashboard", "restore from mini");
  db.tab = false;
  toggleMini();
  checkGrip();
  check(
    String(await call("check-position")) === String(moved),
    "preserve position after restore",
  );
  check(
    !$(".deck-tabs button") && $(".restore-dashboard"),
    "exit with hidden tabs",
  );
  $(".restore-dashboard").click();
  check(!mini && $("header"), "restore without tabs");
  toggleMini();
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  check(!mini && $("header"), "Escape from mini");
  db.tab = true;
  toggleMini();
  $(".tile").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  check(!mini && $("header"), "right click from mini");
  rec = { steps: [], start: Date.now() };
  render();
  check($(".record"), "overlay");
  await call("size", "record", 750, 126);
  await snap("overlayTest");
  check(
    $("#literal").getBoundingClientRect().bottom <= innerHeight,
    "recording controls fit",
  );
  handleEvent("capture", {
    type: "Click",
    selector: { Class: "Edit", Id: "15" },
    value: "100,100,left",
    app: "notepad",
  });
  check($("#literal"), "text control");
  for (let i = 0; i < 2; i++)
    handleEvent("capture", {
      type: "Scroll",
      value: "100,100,-120,vertical",
      app: "notepad",
    });
  check(rec.steps.at(-1).value === "100,100,-240,vertical", "wheel grouping");
  handleEvent("capture", {
    type: "Drag",
    value: "left:[[100,100,0],[130,140,400]]",
    duration: 400,
    app: "paint",
  });
  paused = true;
  handleEvent("capture", { type: "Keys", value: "^s", app: "notepad" });
  await finish();
  check(
    page === "Studio" &&
      current.steps.map((x) => x.type).join() ===
        "Focus,Click,Scroll,Focus,Drag",
    "recording review",
  );
  check(
    JSON.parse(localStorage.luma).decks[0].items.at(-1).steps.length === 5,
    "persisted recording",
  );
  step(current.steps[1]);
  check($("#useElement").checked, "selector enabled");
  click("Save");
  check(
    current.steps[1].selector.Id === "15",
    "selector preserved after step edit",
  );
  const mode = $("#playbackMode");
  mode.value = "Background";
  mode.onchange();
  check(current.background && $(".mode-note"), "stored background selection");
  await run(current);
  check(
    runHistory[0].result.includes("Re-record"),
    "coordinates blocked before playback",
  );
  const fieldClick = current.steps[1];
  step(null, "Keys");
  const capture = $("#shortcut");
  check(
    capture && !$("#keyEditor").hidden && $("#val").parentElement.hidden,
    "shortcut capture field",
  );
  capture.focus();
  capture.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "T",
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  check(
    capture.value === "Ctrl + Shift + T" && $("#val").value === "^+t",
    "capture shortcut",
  );
  $("#target").value = "obs64";
  click("Save");
  const keys = current.steps.at(-1);
  check(
    keys.type === "Keys" && keys.value === "^+t" && keys.app === "obs64",
    "saved Keys",
  );
  step(keys);
  check($("#shortcut").value === "Ctrl + Shift + T", "reload shortcut");
  $("#shortcut").dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "F5",
      bubbles: true,
      cancelable: true,
    }),
  );
  check($("#val").value === "{F5}", "replace shortcut");
  for (const [key, modifiers, expected] of [
    ["~", { shiftKey: true }, "+`"],
    ["Dead", { ctrlKey: true }, "^`"],
    ["`", {}, "`"],
  ]) {
    $("#shortcut").dispatchEvent(
      new KeyboardEvent("keydown", { key, code: "Backquote", ...modifiers }),
    );
    check(
      $("#val").value === expected &&
        $("#shortcut").value === shortcutLabel(expected),
      "capture backtick",
    );
  }
  click("Save");
  const backtick = current.steps.at(-1);
  check(backgroundPlan([backtick])[0].value === "`", "background backtick");
  step(backtick);
  check(
    $("#shortcut").value === "`" && !$("#manualKeys").checked,
    "reopen backtick",
  );
  click("Cancel");
  current.steps.pop();
  const keysPlan = backgroundPlan([
    { type: "Focus", value: "obs64" },
    keys,
    fieldClick,
    { type: "Keys", app: fieldClick.app, value: "^a" },
  ]);
  check(
    keysPlan[0].skip && !keysPlan[1].skip && keysPlan[3].selector.Id === "15",
    "background keys target",
  );
  const transition = {
    type: "Click",
    app: "obs64",
    value: "Invoke",
    selector: { Class: "QPushButton", Label: "Transition", Action: "Invoke" },
  };
  current.steps.push(transition);
  step(transition);
  check(
    $("#val").readOnly &&
      !$("#useElement") &&
      $("#hint").textContent.includes("OBS · Transition"),
    "named control action",
  );
  click("Save");
  const savedAction = current.steps.pop();
  check(
    backgroundPlan([savedAction])[0].selector.Action === "Invoke",
    "control action survives editing and background planning",
  );
  const plan = backgroundPlan([
    { type: "Focus", value: "notepad" },
    fieldClick,
    { type: "Wait", value: "5" },
    { type: "Text", value: "Hello", app: fieldClick.app },
  ]);
  check(
    plan[0].skip &&
      plan[1].skip &&
      plan[3].selector.Id === "15" &&
      !fieldClick.skip,
    "text field routing",
  );
  await run({ background: true, name: "Condition", steps: [a] });
  check(runHistory[0].result === "Completed", "background conditions");
  await run({
    background: true,
    name: "Blocked",
    steps: [
      {
        type: "If open",
        value: "notepad",
        yes: { type: "Keys", app: "notepad", value: "^s^a" },
      },
    ],
  });
  check(
    runHistory[0].result.includes("one shortcut"),
    "unsupported branch preflight",
  );
  nav("Dashboard");
  buttonEdit();
  $("#template").selectedIndex = 1;
  click("Save");
  check(current.background && current.steps.length === 5, "browser template");
  step(current.steps[1]);
  check($("#argument").value === "Automation", "web field");
  $("#argument").value = "Robotics";
  click("Save");
  check(current.steps[1].argument === "Robotics", "web edit");
  await run({
    name: "No page",
    background: true,
    steps: [{ type: "Web click", value: "#example" }],
  });
  check(runHistory[0].result.includes("Web open"), "missing web page");
  step(null, "Close");
  $("#val").value = "notepad";
  click("Save");
  check(current.steps.at(-1).type === "Close", "Close step saved");
  check(
    backgroundHint(current.steps).includes("Foreground"),
    "background Close blocked",
  );
  step(null, "Find Window");
  $("#val").value = "notepad";
  $("#binding").value = "Report";
  $("#winMatch").value = "Contains";
  $("#winTitle").value = "Report";
  $("#onFail").value = "Retry";
  click("Save");
  check(
    current.steps.at(-1).rule.title === "Report" &&
      current.steps.at(-1).failure === "Retry",
    "find binding editor",
  );
  step(null, "Close");
  $("#winMode").value = "Reference";
  $("#winMode").onchange();
  $("#winRef").value = "Report";
  $("#winRef").oninput();
  click("Save");
  check(
    current.steps.at(-1).rule.ref === "Report" &&
      current.steps.at(-1).value === "notepad",
    "reference editor",
  );
  const mock = {
    app: "notepad",
    pid: 5,
    handle: 25,
    started: "123",
    kind: "editor",
    active: true,
  };
  let attemptCount = 0,
    actions = [];
  const mockJob = { index: 0, warnings: [], output: [] };
  const tryStep = createRunner(
    mockJob,
    async (op, s) => {
      if (op === "windows") return ++attemptCount === 1 ? [] : [mock];
      actions.push(s);
    },
    async () => {},
    async () => null,
  );
  await tryStep({
    type: "Find Window",
    value: "notepad",
    bind: "report",
    failure: "Retry",
    retries: 1,
  });
  await tryStep({
    type: "Close",
    value: "notepad",
    rule: { mode: "Reference", ref: "report" },
  });
  check(
    actions[0]?.window.handle === 25 && attemptCount === 3,
    "retry and tracked close",
  );
  await tryStep({
    type: "Close",
    value: "notepad",
    rule: { mode: "Reference", ref: "unknown" },
    failure: "Recovery",
    recovery: { type: "Minimize", value: "notepad" },
  });
  check(
    actions[1]?.type === "Minimize" && mockJob.warnings.length === 1,
    "recovery",
  );
  check(
    chooseMatches([mock, { ...mock, handle: 26 }], { mode: "Newest" })
      .length === 2,
    "do not guess tied timestamps",
  );
  check(
    chooseMatches([{ ...mock, started: "321" }], {
      mode: "This session",
      identity: mock,
    }).length === 0,
    "handle reuse",
  );
  let attempts = 0,
    acted = [];
  const both = [mock, { ...mock, handle: 26 }];
  const branch = createRunner(
    mockJob,
    async (op, s) => {
      if (op === "windows") return ++attempts === 1 ? [] : both;
      acted.push(s.window.handle);
    },
    async () => {},
    async (s, list) => list[1],
  );
  await branch({
    type: "Close",
    value: "notepad",
    rule: { mode: "All matches" },
    failure: "Wait until available",
  });
  check(acted.join() === "25,26", "wait then all matches");
  await branch({ type: "Close", value: "notepad", multiple: "Ask" });
  check(acted.join() === "25,26,26", "ask targets selected instance");
  const prev = mockJob.warnings.length;
  await branch({ type: "Close", value: "notepad", failure: "Skip" });
  check(acted.length === 3 && mockJob.warnings.length === prev, "silent skip");
  let sent = 0;
  const uncertain = createRunner(
    { ...mockJob, background: true, warnings: [] },
    async (op) => {
      if (op === "windows") return [{ ...mock, app: "obs64" }];
      sent++;
      throw Error(
        "OBS transition sent but unconfirmed. Check Program before running again.",
      );
    },
    async () => {},
    async () => null,
  );
  await uncertain({ ...transition, failure: "Retry", retries: 2 });
  check(sent === 1, "avoid repeating an unconfirmed transition");
  nav("Dashboard");
  pick(db.decks.length - 1);
  current = D().items[0];
  const removedId = current.id;
  editDeck();
  click("Delete deck");
  check(
    modal.textContent.includes("Utilities") &&
      modal.textContent.includes("1 workflow"),
    "deck deletion summary",
  );
  click("Cancel");
  check(D().items[0].id === removedId && editing, "cancel deck deletion");
  click("Delete deck");
  click("Delete");
  check(
    !current &&
      !editing &&
      D().name === "Meetings" &&
      !all().some((t) => t.id === removedId),
    "remove deck and switch to neighbor",
  );
  check(
    JSON.parse(localStorage.luma).decks.length === 3,
    "persist deck deletion",
  );
  while (db.decks.length > 1) {
    pick(0);
    editDeck();
    click("Delete deck");
    click("Delete");
  }
  editDeck();
  click("Delete deck");
  check(modal.textContent.includes("last deck"), "last deck warning");
  click("Delete");
  check(
    db.index === 0 && D().name === "My deck" && !D().items.length && $(".grid"),
    "usable empty dashboard",
  );
  toggleMini();
  check(
    $(".deck-tabs").textContent.includes("My deck"),
    "mini deck after deletion",
  );
  toggleMini();
  console.log("Stop key:", stopKey);
  return "Passed: simulated recording, persistence, onboarding, deck, button, studio, native state, foreground guard, playback, activity, settings, mini";
})();
