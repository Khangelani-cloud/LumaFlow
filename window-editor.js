function windowSummary(w) {
  return (
    (w.title || "(untitled)") +
    " · " +
    w.app +
    " · PID " +
    w.pid +
    " · HWND " +
    w.handle
  );
}
function targetOptions(t, v) {
  const r = v.rule || {};
  const modes = [
    "Unique",
    "Reference",
    "Active",
    "Newest",
    "Oldest",
    "Instance number",
    "This session",
  ];
  if (t === "Close") modes.push("All matches");
  const control = windowActions.includes(t) || inputStep(t);
  return (
    (control
      ? '<fieldset id="winOptions"><legend>Window target</legend>' +
        field("Choose", choice("winMode", modes, r.mode)) +
        '<div id="byRef">' +
        field(
          "Named reference",
          '<input id="winRef" list="bindings" value="' +
            esc(r.ref) +
            '"><datalist id="bindings">' +
            current.steps
              .filter((s) => s.bind)
              .map((s) => '<option value="' + esc(s.bind) + '"></option>')
              .join("") +
            "</datalist>",
        ) +
        "</div>" +
        '<div id="byRule">' +
        field(
          "Title",
          choice(
            "winMatch",
            ["Exact", "Contains", "Wildcard", "Regex"],
            r.match,
          ) + input("winTitle", r.title),
        ) +
        '<div id="byNumber">' +
        field(
          "Instance (oldest process first)",
          input("winNumber", r.number || 1, "number"),
        ) +
        "</div>" +
        "<details><summary>Advanced matching</summary>" +
        field("Window class", input("winKind", r.kind)) +
        field("Executable path", input("winPath", r.path)) +
        field("PID", input("winPid", r.pid || "", "number")) +
        field("Window handle", input("winHandle", r.handle || "", "number")) +
        "</details>" +
        '<div class="row"><button type="button" id="pickWin">Pick window</button><button type="button" id="refreshWin">Refresh</button></div>' +
        "<p>Hover over a window and press F6 to pick it. Esc cancels. Select a row for a title rule or choose This session to lock its identity.</p>" +
        '<div id="preview"></div></div>' +
        field(
          "Multiple matches",
          choice(
            "multiple",
            ["Use failure policy", "Ask", "Skip", "Stop"],
            v.multiple,
          ),
        ) +
        (t === "Close"
          ? field(
              "Already closed",
              choice("missing", ["Continue", "Use failure policy"], v.missing),
            )
          : "") +
        "</fieldset>"
      : "") +
    (["Find Window", "Launch"].includes(t)
      ? field(
          t === "Launch" ? "Save window as (optional)" : "Save window as",
          input("binding", v.bind),
        )
      : "") +
    (t === "Launch"
      ? field(
          "Allow one new window in a reused process",
          '<input type="checkbox" id="reuse" ' +
            (v.allowReuse ? "checked" : "") +
            ">",
        )
      : "") +
    '<details class="failure"><summary>On failure · ' +
    esc(v.failure || failureDefault({ type: t })) +
    "</summary>" +
    field(
      "Action",
      choice(
        "onFail",
        [
          "Stop",
          "Skip",
          "Warn and continue",
          "Retry",
          "Wait until available",
          "Ask",
          "Recovery",
        ],
        v.failure || failureDefault({ type: t }),
      ),
    ) +
    field("Retries", input("retries", v.retries ?? 2, "number")) +
    field(
      "Close / launch / availability timeout (ms)",
      input("timeout", v.timeout || (t === "Launch" ? 5000 : 3000), "number"),
    ) +
    field(
      "Recovery step",
      choice(
        "recovery",
        ["Wait", "Focus", "Restore", "Minimize", "Launch", "Web open"],
        v.recovery?.type,
      ) + input("recoveryValue", v.recovery?.value || "500"),
    ) +
    "<p>Retry and Wait warn and continue when exhausted. Recovery runs one alternate action. Retrying can repeat side effects.</p></details>"
  );
}
function readRule() {
  const mode = $("#winMode").value;
  if (mode === "Reference") return { mode, ref: $("#winRef").value.trim() };
  const rule = {
    mode,
    match: $("#winMatch").value,
    title: $("#winTitle").value,
    kind: $("#winKind").value,
    path: $("#winPath").value,
    pid: Number($("#winPid").value),
    handle: Number($("#winHandle").value),
    number: Math.max(1, Math.floor(+$("#winNumber").value)),
  };
  if (mode === "This session") rule.identity = $("#winOptions").identity;
  return rule;
}
function readOptions(item) {
  if ($("#winOptions")) {
    item.rule = readRule();
    item.multiple = $("#multiple").value;
    if (item.rule.mode === "Reference" && !item.rule.ref)
      throw Error("Choose a reference name.");
    if (item.rule.mode === "This session" && !item.rule.identity)
      throw Error("Pick a window to bind this session.");
    if (
      item.rule.mode === "All matches" &&
      !confirm(
        "Request normal closure of every matching window, including future matches?",
      )
    )
      return false;
    if ($("#missing")) item.missing = $("#missing").value;
  }
  if ($("#binding")) item.bind = $("#binding").value.trim();
  if (item.type === "Find Window" && !item.bind)
    throw Error("Name this window reference.");
  if ($("#reuse")) item.allowReuse = $("#reuse").checked;
  item.failure = $("#onFail").value;
  item.retries = Math.max(0, Math.min(10, Math.floor(+$("#retries").value)));
  item.timeout = Math.max(
    200,
    Math.min(60000, Math.floor(+$("#timeout").value)),
  );
  if (item.failure === "Recovery")
    item.recovery = {
      type: $("#recovery").value,
      value: $("#recoveryValue").value,
    };
  return true;
}
function setupWindowEditor(t, v) {
  const opt = $("#winOptions");
  $("#val").oninput = null;
  if (!opt) return;
  opt.identity = t === v.type ? v.rule?.identity : null;
  const mode = $("#winMode"),
    app = $("#target") || $("#val"),
    view = $("#preview");
  let serial = 0,
    timer;
  function select(w) {
    if (w.duplicate || !w.title) mode.value = "This session";
    app.value = w.app;
    opt.identity = w;
    $("#winKind").value = w.kind;
    $("#winPath").value = w.path;
    $("#winTitle").value = mode.value === "This session" ? "" : w.title;
    $("#winMatch").value = "Exact";
    $("#winPid").value = $("#winHandle").value = "";
    if (mode.value !== "This session") mode.value = "Unique";
    refresh();
  }
  async function refresh() {
    const seq = ++serial;
    const rule = readRule();
    $("#byRef").hidden = rule.mode !== "Reference";
    $("#byRule").hidden = rule.mode === "Reference";
    $("#byNumber").hidden = rule.mode !== "Instance number";
    if (rule.mode === "Reference") return;
    if (!app.value.trim()) {
      view.textContent = "Enter an application or pick a window.";
      return;
    }
    try {
      const windows = await call(
        "windows",
        windowQuery({ value: app.value }, rule),
      );
      if (seq !== serial || !opt.isConnected) return;
      const chosen = chooseMatches(windows, rule);
      view.replaceChildren(
        document.createTextNode(
          chosen.length + " selected · " + windows.length + " matching windows",
        ),
      );
      for (const w of windows) {
        const b = document.createElement("button");
        b.textContent = (chosen.includes(w) ? "✓ " : "") + windowSummary(w);
        b.title = w.path;
        b.onclick = () =>
          select({
            ...w,
            duplicate: windows.some(
              (other) =>
                other !== w && other.title === w.title && other.kind === w.kind,
            ),
          });
        view.append(b);
      }
    } catch (e) {
      if (seq === serial) view.textContent = e.message;
    }
  }
  $("#winRef").oninput = () => {
    const source = current.steps.find(
      (s) => s.bind && s.bind === $("#winRef").value,
    );
    if (source) app.value = processName(source.value);
  };
  opt.oninput = app.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 240);
  };
  mode.onchange = () => {
    if (mode.value === "This session" && opt.identity) select(opt.identity);
    else refresh();
  };
  $("#refreshWin").onclick = refresh;
  $("#pickWin").onclick = async () => {
    try {
      const w = await call("pick-window");
      if (w && opt.isConnected) select(w);
    } catch (e) {
      view.textContent = e.message;
    }
  };
  refresh();
}
function askWindow(s, windows, message, retry = true) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = message || "Choose one window for " + s.type;
    section.append(heading);
    let result;
    function option(label, value) {
      const button = document.createElement("button");
      button.textContent = label;
      button.onclick = () => {
        result = value;
        dialog.close();
      };
      section.append(button);
    }
    for (const w of windows) option(windowSummary(w), w);
    if (!windows.length) {
      if (retry) option("Retry", "retry");
      option("Skip", "skip");
    }
    option(windows.length ? "Cancel selection" : "Stop", null);
    dialog.append(section);
    document.body.append(dialog);
    dialog.className = "window-question";
    dialog.onclose = () => {
      dialog.remove();
      resolve(result);
    };
    dialog.showModal();
  });
}
