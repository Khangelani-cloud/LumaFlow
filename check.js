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
  await snap("dashTest");
  editDeck();
  check($(".wide"), "deck");
  click("Done");
  buttonEdit(D().items[0]);
  check(modal.open, "button");
  modal.close();
  studio();
  step(null, "Wait");
  $("#val").value = "10";
  click("Save");
  check(current.steps.length === 2, "save");
  click("Advanced");
  check($(".dots"), "advanced");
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
  check(db.history[0].result === "Completed", "playback");
  nav("Activity");
  check($(".log"), "activity");
  nav("Settings");
  check($(".panel"), "settings");
  nav("Dashboard");
  toggleMini();
  check($(".tabs"), "mini");
  toggleMini();
  rec = { steps: [], start: Date.now() };
  render();
  check($(".record"), "overlay");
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
    db.history[0].result.includes("Re-record"),
    "coordinates blocked before playback",
  );
  const fieldClick = current.steps[1];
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
  check(db.history[0].result === "Completed", "background conditions");
  await run({
    background: true,
    name: "Blocked",
    steps: [
      { type: "If open", value: "notepad", yes: { type: "Keys", value: "^s" } },
    ],
  });
  check(
    db.history[0].result.includes("requires Foreground"),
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
  check(db.history[0].result.includes("Web open"), "missing web page");
  console.log("Stop key:", stopKey);
  return "Passed: simulated recording, persistence, onboarding, deck, button, studio, native state, foreground guard, playback, activity, settings, mini";
})();
