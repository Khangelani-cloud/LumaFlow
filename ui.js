const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog"),
  call = host.call;
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const colors = [
  "#47adff",
  "#bc81ff",
  "#66efc9",
  "#ff7676",
  "#ffce55",
  "#9ae96a",
  "#50dff5",
  "#ff96cf",
];
const icons =
  "sunrise monitor folder mic video moon table cloud camera calculator sticky-note lock music volume-1 volume-2 skip-forward folder-open keyboard play timer pencil palette".split(
    " ",
  );
const I = (name, size = 17) =>
  `<i data-lucide="${name}" width="${size}" height="${size}"></i>`;
const id = () => crypto.randomUUID();
const sample = (name, i, value) => ({
  name,
  icon: icons[i],
  color: colors[i % 8],
  id: id(),
  steps: [{ type: "Launch", value }],
});
const deck = (name) => ({
  name,
  cols: 6,
  rows: 3,
  size: 112,
  gap: 7,
  labels: true,
  items: [],
});
const db = JSON.parse(localStorage.luma || "null") || {
  decks: ["Everyday", "Editing", "Meetings", "Utilities"].map(deck),
  index: 0,
  tab: true,
  top: true,
  opacity: 100,
  advanced: false,
};
// Activity (including browser results) belongs only to this running window.
const runHistory = [];
let stopKey = "F12";
let page = db.ready ? "Dashboard" : "Welcome",
  advanced = db.advanced,
  mini = false,
  editing = false,
  current,
  selected = 0,
  active,
  rec,
  paused,
  timer,
  tick,
  drag,
  zoom = 1;
const D = () => db.decks[db.index],
  all = () => db.decks.flatMap((d) => d.items);
const save = () => (localStorage.luma = JSON.stringify(db));
// Remove history written by earlier releases without changing saved workflows.
if (Object.hasOwn(db, "history")) {
  delete db.history;
  save();
}
function seed() {
  D().items.push(
    sample("Open notes", 10, "notepad"),
    sample("Calculator", 9, "calc"),
    sample("Open folder", 2, "explorer"),
    sample("Paint", 21, "mspaint"),
    sample("Character Map", 17, "charmap"),
    sample("Screenshot", 8, "SnippingTool"),
    sample("Task Manager", 6, "taskmgr"),
    sample("System info", 1, "msinfo32"),
    sample("Control Panel", 7, "control"),
    sample("Magnifier", 0, "magnify"),
    sample("Keyboard", 17, "osk"),
    sample("Remote Desktop", 4, "mstsc"),
  );
  db.decks[1].items.push(sample("Paint", 21, "mspaint"));
  db.decks[3].items.push(sample("Calculator", 9, "calc"));
}
let handlers = [],
  toastTimer;
function act(f) {
  return handlers.push(f) - 1;
}
const B = (label, f, c = "", title = "") =>
  `<button title="${esc(title)}" data-a="${act(f)}" class="${c}">${label}</button>`;
document.onclick = (e) => {
  let b = e.target.closest("[data-a]");
  if (b) handlers[b.dataset.a]?.(e);
};
const field = (label, html) => `<label><span>${label}</span>${html}</label>`;
const input = (k, v = "", type = "text") =>
  `<input id="${k}" type="${type}" value="${esc(v)}">`;
const choice = (k, arr, v) =>
  `<select id="${k}">${arr.map((x) => `<option ${x === v ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
function resultTone(result) {
  if (result === "Completed") return "success";
  if (result === "Stopped" || result === "Completed with warnings")
    return "warning";
  return "error";
}
function toast(s, tone = "") {
  let t = $("aside");
  t.className = tone;
  t.textContent = s;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3600);
}
function popup(title, content, ok, label = "Save", buttonClass = "blue") {
  modal.innerHTML = `<h2>${title}</h2><section>${content}</section><footer>${B("Cancel", () => modal.close())}${B(label, ok, buttonClass)}</footer>`;
  modal.showModal();
  lucide.createIcons();
}
function persist() {
  save();
  if (!rec)
    call(
      "keys",
      all()
        .filter((x) => x.key)
        .map((x) => [x.id, x.key]),
    ).then((a) => {
      if (a.length) toast("Unavailable shortcut " + a.join(", "));
    });
}
function done() {
  modal.close();
  persist();
  render();
}
const logo =
  '<b class="logo"><svg viewBox="0 0 32 32"><path fill="white" d="M3 2 Q5 7 17 10 Q27 13 30 27 L27 30 Q23 15 15 13 Q5 9 3 2 M3 2 Q2 10 11 16 Q17 21 18 30 H22 Q20 20 12 14 Q5 10 3 2"/></svg></b>';
const brand = logo + "<strong>LumaFlow</strong>";
const win = () =>
  ["min", "max", "close"]
    .map((k, i) =>
      B(I(["minus", "square", "x"][i], 15), () => call(k), "plain"),
    )
    .join("");
function nav(p) {
  editing = false;
  page = p;
  render();
}
function welcome() {
  return `<header>${brand}<em></em>${win()}</header><div class="welcome">${logo}<h1>Welcome to LumaFlow</h1><p>Record a task once. Run it with a click.</p>${B(
    I("circle-dot") + "Record my first workflow",
    () => {
      startApp();
      record();
    },
    "blue",
  )}${B(I("layout-grid") + "Explore a sample deck", () => {
    seed();
    startApp();
  })}${B(
    I("folder-open") + "Create a workflow",
    () => {
      startApp();
      studio();
    },
    "",
  )}${B("Skip for now", startApp, "link")}</div>`;
}
function startApp() {
  db.ready = true;
  persist();
  nav("Dashboard");
}
function render() {
  if (modal.open) return;
  handlers = [];
  main.className = rec ? "record" : mini ? "mini" : "";
  main.innerHTML = rec
    ? overlay()
    : mini
      ? tabs() + tiles()
      : page === "Welcome"
        ? welcome()
        : `<header>${brand}<span class="divider"></span><div class="segments">${["Dashboard", "Studio", "Activity"].map((p) => B(p, () => (p === "Studio" ? studio(current) : nav(p)), page === p ? "nav on" : "nav")).join("")}</div><em></em>${B(I("settings"), () => nav("Settings"), "plain", "Settings")}<span class="divider"></span>${win()}</header>${{ Dashboard: dashboard, Studio: editor, Activity: activity, Settings: settings }[page]()}<footer class="status"><b></b>${active ? "Running · " + esc(active.item.name) : "Ready"}<em></em>${B("", () => nav("Settings"), "link update-badge")}${B("Stop all　 " + stopKey, stop, "plain emergency")}</footer>`;
  paintUpdates();
  lucide.createIcons();
  document
    .querySelectorAll("[data-change]")
    .forEach((x) => (x.onchange = () => handlers[x.dataset.change](x)));
  document.querySelectorAll("[data-drag]").forEach((x) => {
    x.ondragstart = () => (drag = +x.dataset.drag);
    x.ondragover = (e) => e.preventDefault();
    x.ondrop = (e) => {
      e.preventDefault();
      let arr = page === "Studio" ? current.steps : D().items;
      let dest = +x.dataset.drag;
      arr.splice(dest, 0, arr.splice(drag, 1)[0]);
      selected = dest;
      save();
      render();
    };
  });
}
const deckIcon = (i) =>
  I(["house", "film", "video", "layout-grid"][i] || "layers");
function pick(i) {
  current = null;
  db.index = i;
  save();
  editing = false;
  if (mini) sizeMini();
  render();
}
function decks() {
  return db.decks
    .map((d, i) =>
      B(
        deckIcon(i) + esc(d.name),
        () => pick(i),
        db.index === i ? "sel" : "plain",
      ),
    )
    .join("");
}
function tabs() {
  return `<div class="tabs"><div class="mini-grip" title="Drag to move Mini Deck">${I("grip-vertical", 18)}<span>Move</span></div><div class="deck-tabs">${db.tab ? decks() : ""}</div>${B(I("maximize-2", 15) + "<span>Dashboard</span>", toggleMini, "restore-dashboard", "Return to Dashboard (Esc)")}${B(I("x", 16), () => call("close"), "mini-close", "Close LumaFlow")}</div>`;
}
function sizeMini() {
  let d = D();
  call(
    "size",
    "mini",
    Math.max(210, d.cols * (d.size + d.gap) + 12),
    d.rows * (d.size + d.gap) + 48,
    db.top,
    db.opacity / 100,
  );
}
function toggleMini() {
  mini = !mini;
  if (mini) sizeMini();
  else {
    page = "Dashboard";
    call("size", "full");
  }
  render();
}
document.addEventListener("keydown", (e) => {
  if (mini && e.key === "Escape" && !modal.open) {
    e.preventDefault();
    toggleMini();
  }
});
document.oncontextmenu = (e) => {
  if (mini) {
    e.preventDefault();
    toggleMini();
    return;
  }
  let x = e.target.closest("[data-tile]");
  if (x && !modal.open) buttonEdit(D().items[x.dataset.tile]);
};
function tile(t) {
  return `<span style="color:${t.color}">${I(t.icon, mini ? 30 : 48)}</span>${D().labels ? esc(t.name) : ""}`;
}
function tiles() {
  let d = D();
  return `<div class="grid" style="--n:${d.cols};gap:${d.gap}px;--sz:${mini || editing ? d.size + "px" : "min(100%, calc((100vh - 170px) / " + d.rows + " - " + d.gap + "px))"}">${d.items.map((t, i) => `<button class="tile" data-tile="${i}" title="${esc(t.name)}" ${editing ? "draggable=true data-drag=" + i : ""} data-a="${act(() => (editing ? buttonEdit(t) : run(t)))}">${tile(t)}</button>`).join("")}${mini ? "" : B(I("plus", 34) + "Add", () => buttonEdit(), "tile add")}</div>`;
}
function dashboard() {
  return `<article><nav><h3>Decks</h3>${decks()}<hr>${B(
    I("plus") + "New deck",
    () =>
      popup("New deck", input("dn", "My deck"), () => {
        db.decks.push(deck($("#dn").value.trim() || "My deck"));
        db.index = db.decks.length - 1;
        editing = true;
        done();
      }),
    "plain",
  )}</nav><section><div class="bar"><h2>${editing ? "Edit deck" : esc(D().name)}</h2><em></em>${editing ? "" : B(D().cols + " × " + D().rows + I("chevron-down"), editDeck) + B(I("pencil") + "Edit deck", editDeck) + B(I("layout-grid") + "Mini deck", toggleMini) + B(I("circle-dot") + "Record workflow", () => record(), "blue")}</div>${tiles()}</section>${editing ? inspector() : ""}</article>`;
}
function editDeck() {
  editing = true;
  render();
}
function deleteDeck() {
  const d = D();
  if (active && d.items.includes(active.item))
    return toast("Stop the running workflow before deleting this deck.");
  const count = d.items.length;
  const name = $("#dn").value.trim() || d.name;
  popup(
    "Delete deck?",
    `<p>Delete <strong>${esc(name)}</strong> and its ${count} ${count === 1 ? "workflow" : "workflows"}? This cannot be undone.</p>` +
      (db.decks.length === 1
        ? "<p>This is your last deck. A new empty deck will replace it.</p>"
        : ""),
    () => {
      db.decks.splice(db.index, 1);
      if (!db.decks.length) db.decks.push(deck("My deck"));
      db.index = Math.min(db.index, db.decks.length - 1);
      current = null;
      selected = 0;
      editing = false;
      done();
      toast("Deck deleted");
    },
    "Delete",
    "red",
  );
}
function inspector() {
  let d = D();
  return `<nav class="wide">${field("Deck name", input("dn", d.name))}${[
    "cols",
    "rows",
    "size",
    "gap",
  ]
    .map((k, i) =>
      field(
        ["Columns", "Rows", "Button size", "Spacing"][i],
        `<input type="${i < 2 ? "number" : "range"}" value="${d[k]}" min="${[1, 1, 70, 0][i]}" max="${[12, 12, 200, 24][i]}" data-change="${act(
          (x) => {
            d[k] = Math.min(+x.max, Math.max(+x.min, Math.round(+x.value)));
            d.name = $("#dn").value || d.name;
            save();
            render();
          },
        )}">`,
      ),
    )
    .join(
      "",
    )}${toggle("Show labels", d, "labels")}<hr><h3>Mini Deck</h3>${toggle("Show deck tabs", db, "tab")}${B(
    "Done",
    () => {
      d.name = $("#dn").value || d.name;
      editing = false;
      done();
    },
    "blue",
  )}<hr>${B(I("trash-2") + "Delete deck", deleteDeck, "plain delete-deck")}</nav>`;
}
function buttonEdit(t) {
  let orig = t;
  t = t || {
    id: id(),
    name: "New workflow",
    steps: [],
    color: colors[0],
    icon: "play",
  };
  popup(
    "Button editor",
    `<div class="row"><button class="tile preview">${tile(t)}</button><section>${field("Label", input("bn", t.name))}${field("Shortcut", input("hk", t.key))}${field("Icon", choice("ic", icons, t.icon))}<div class="row palette">${colors
      .map((c) =>
        B(
          "",
          () => {
            $("#color").value = c;
            preview();
          },
          "swatch",
          "Color " + c,
        ).replace("<button", '<button style="background:' + c + '"'),
      )
      .join(
        "",
      )}</div><input type="hidden" id="color" value="${t.color}"></section></div>${
      orig
        ? B("Edit workflow", () => {
            modal.close();
            studio(t);
          }) +
          B("Remove button", () => {
            if (confirm("Remove button and its workflow?")) {
              D().items.splice(D().items.indexOf(t), 1);
              current = null;
              done();
            }
          })
        : field(
            "Start with",
            choice(
              "template",
              ["Blank workflow", "Browser · Wikipedia search"],
              "Blank workflow",
            ),
          )
    }`,
    () => {
      let key = $("#hk").value.replaceAll(" ", "");
      if (
        key &&
        !/^(Ctrl|Alt|Shift)\+((Ctrl|Alt|Shift)\+)*[A-Z0-9]$/i.test(key)
      )
        return alert("Use a shortcut like Ctrl+Alt+D");
      Object.assign(t, values(), { key });
      if (!orig && $("#template").selectedIndex === 1) {
        t.background = true;
        if (t.name === "New workflow") t.name = "Wikipedia search";
        t.steps = [
          { type: "Web open", value: "https://www.wikipedia.org/" },
          { type: "Web fill", value: "#searchInput", argument: "Automation" },
          { type: "Web press", value: "#searchInput", argument: "Enter" },
          { type: "Web wait", value: "#firstHeading" },
          { type: "Web read", value: "#firstHeading" },
        ];
      }
      if (!orig) D().items.push(t);
      done();
      if (!orig) studio(t);
    },
  );
  function values() {
    return {
      name: $("#bn").value.trim() || t.name,
      icon: $("#ic").value,
      color: $("#color").value,
    };
  }
  function preview() {
    $(".preview").innerHTML = tile(values());
    modal.querySelectorAll(".swatch").forEach((button, i) => {
      const selected = colors[i] === $("#color").value;
      button.setAttribute("aria-pressed", selected);
      button.innerHTML = selected ? I("check", 16) : "";
    });
    lucide.createIcons();
  }
  preview();
  $("#bn").oninput = $("#ic").onchange = preview;
}
const webActions = {
  "Web open": [
    "Website URL",
    "Open an HTTP or HTTPS address in a fresh background Edge session.",
  ],
  "Web click": ["Page target", "Click a link or button."],
  "Web fill": [
    "Page target",
    "Replace a field’s text. Values are saved locally. Never enter secrets.",
    "Text",
  ],
  "Web press": [
    "Page target",
    "Send a key to this element, e.g. Enter or Tab.",
    "Key",
  ],
  "Web select": [
    "Page target",
    "Choose a dropdown option by its visible label.",
    "Option label",
  ],
  "Web wait": [
    "Page target",
    "Wait up to 10 seconds for this element to appear.",
  ],
  "Web scroll": ["Page target", "Scroll this element into view."],
  "Web read": [
    "Page target",
    "Save up to 1,000 visible characters in Activity. Avoid private data.",
  ],
  "If web visible": [
    "Page target",
    "Check visibility now. Use Web wait first for slow pages.",
  ],
};
const isWeb = (t) => Object.hasOwn(webActions, t);
const types = [
  "Launch",
  "Focus",
  "Minimize",
  "Maximize",
  "Restore",
  "Close",
  "Click",
  "Keys",
  "Text",
  "Wait",
  "If open",
  "If minimized",
  "Scroll",
  "Drag",
  "Find Window",
  ...Object.keys(webActions),
];
const icon = (t) =>
  isWeb(t)
    ? I("globe")
    : I(
        [
          "app-window",
          "scan",
          "minus",
          "square",
          "copy",
          "square-x",
          "mouse-pointer",
          "keyboard",
          "type",
          "clock",
          "git-branch",
          "git-branch",
          "mouse",
          "move",
          "search",
        ][types.indexOf(t)] || "play",
      );
const cond = (s) => s.type.startsWith("If");
const inputStep = (t) =>
  ["Click", "Keys", "Text", "Scroll", "Drag"].includes(t);
function studio(t) {
  current = t || D().items[0];
  selected = 0;
  if (!current) {
    nav("Dashboard");
    return buttonEdit();
  }
  nav("Studio");
}
function targetDescription(s) {
  if (!s.selector)
    return ["Click", "Drag", "Scroll"].includes(s.type)
      ? "Screen coordinates"
      : "";
  const { Class, Label, Id } = s.selector;
  if (s.selector.Action)
    return (s.app === "obs64" ? "OBS" : s.app) + " · " + (Label || Id);
  return (
    "UI Automation · " +
    [Class, Label || Id || "control"].filter(Boolean).join(" ")
  );
}
function editor() {
  const steps = current.steps;
  const nodes = steps
    .map(
      (s, i) =>
        `<div class="node ${selected === i ? "chosen" : ""}" draggable="true" data-drag="${i}">${B(
          icon(s.type) +
            esc(s.selector?.Action || s.type) +
            (s.selector?.Action ? " · " + esc(targetDescription(s)) : "") +
            (s.bind ? " → " + esc(s.bind) : "") +
            (s.rule?.ref
              ? " · @" + esc(s.rule.ref)
              : s.rule?.identity
                ? " · HWND " + esc(s.rule.identity.handle)
                : s.rule?.title
                  ? " · " + esc(s.rule.title)
                  : "") +
            (s.selector?.Action
              ? ""
              : (targetDescription(s)
                  ? " · " + esc(targetDescription(s))
                  : "") +
                "　" +
                esc(
                  s.type === "Keys"
                    ? shortcutLabel(s.value) || s.value
                    : s.type === "Drag"
                      ? s.value.slice(0, 33) + "…"
                      : s.value,
                )),
          () => {
            selected = i;
            step(s);
          },
          "plain",
        )}<em></em>${B(
          I("trash-2"),
          () => {
            steps.splice(i, 1);
            selected = 0;
            save();
            render();
          },
          "plain",
        )} </div>${cond(s) ? `<div class="branches"><span>Yes · ${esc(s.yes?.type)} ${esc(s.yes?.value)}</span><span>No · ${esc(s.no?.type)} ${esc(s.no?.value)}</span></div>` : ""}`,
    )
    .join("");
  return `<div class="bar">${B(I("arrow-left"), () => nav("Dashboard"), "plain")}<h3>${esc(current.name)}</h3>${B(I("pencil"), () => buttonEdit(current), "plain")}<em></em><div class="segments">${[
    "Simple",
    "Advanced",
  ]
    .map((n, i) =>
      B(
        n,
        () => {
          advanced = !!i;
          render();
        },
        advanced === !!i ? "nav on" : "nav",
      ),
    )
    .join(
      "",
    )}</div>${modeControl()}${B(I("play") + "Run", () => run(current), "blue")}</div>${current.background ? '<div class="mode-note">' + esc(backgroundHint(steps)) + "</div>" : ""}<article>${advanced ? "<nav><h3>Actions</h3>" + types.map((t) => B(icon(t) + t, () => step(null, t))).join("") + "</nav>" : ""}<section class="${advanced ? "dots" : ""}"><div class="flow" style="zoom:${advanced ? zoom : 1}"><h3>${advanced ? "▷ Start" : "Workflow steps"}</h3>${nodes}<div class="row">${B(I("circle-dot") + "Record more steps", () => record(current))}${B("+ Add step", () => step())}</div></div></section>${
    advanced
      ? '<nav class="wide"><h3>Properties</h3>' +
        esc(steps[selected]?.type) +
        "<p>" +
        esc(steps[selected]?.value) +
        "</p>" +
        (steps[selected] ? B("Edit step", () => step(steps[selected])) : "") +
        "<hr>Zoom" +
        B("−", () => {
          zoom = Math.max(0.5, zoom - 0.1);
          render();
        }) +
        B("+", () => {
          zoom = Math.min(2, zoom + 0.1);
          render();
        }) +
        "</nav>"
      : ""
  }</article>`;
}
function step(s, type = "Wait") {
  let v = s || { type, value: type === "Wait" ? "500" : "" };
  popup(
    "Workflow step",
    field("Action", choice("kind", types, v.type)) +
      field("Value", input("val", v.value)) +
      '<div id="keyEditor" hidden>' +
      field(
        "Shortcut",
        '<input id="shortcut" readonly placeholder="Press keys to record shortcut">',
      ) +
      field(
        "Enter SendKeys syntax manually",
        '<input id="manualKeys" type="checkbox">',
      ) +
      "</div>" +
      '<p id="hint"></p>' +
      B(
        "Browse…",
        async () => {
          $("#val").value = (await call("pick")) || $("#val").value;
        },
        "browse",
      ) +
      '<div id="extra"></div><div id="window-editor"></div>',
    () => {
      let type = $("#kind").value,
        value = $("#val").value;
      if (
        !value ||
        (type === "Wait" && !(Number(value) >= 0 && Number(value) <= 600000))
      )
        return alert("Enter a valid value");
      let item = { type, value };
      if (isWeb(type)) {
        if (type === "Web open") {
          try {
            const url = new URL(value);
            if (
              !["http:", "https:"].includes(url.protocol) ||
              url.username ||
              url.password
            )
              throw Error();
          } catch {
            return alert(
              "Enter a website URL starting with http:// or https:// without credentials.",
            );
          }
        }
        if (webActions[type][2]) {
          item.argument = $("#argument").value;
          if (!item.argument && type !== "Web fill")
            return alert("Enter " + webActions[type][2]);
        }
      }
      if (inputStep(type)) {
        item.app = $("#target").value;
        if (!item.app) return alert("Enter target process");
        if (type === "Click" && v.selector?.Action) {
          item.selector = v.selector;
          item.value = v.selector.Action;
          item.app = v.app;
        } else if ($("#useElement")?.checked) {
          if (item.app !== s.app)
            return alert("Uncheck UI Automation to change the target process.");
          item.selector = s.selector;
        }
      }
      if (cond(item))
        for (let k of ["yes", "no"])
          if ($("#" + k).value !== "Continue")
            item[k] = { type: $("#" + k).value, value: $("#" + k + "v").value };
      try {
        if (!readOptions(item)) return;
      } catch (e) {
        return alert(e.message);
      }
      if (!current.steps.length && type === "Web open")
        current.background = true;
      if (s) current.steps[current.steps.indexOf(s)] = item;
      else current.steps.push(item);
      done();
    },
  );
  function hints() {
    let t = $("#kind").value;
    if (
      $("#val").dataset.type &&
      t !== $("#val").dataset.type &&
      (t === "Keys" || $("#val").dataset.type === "Keys")
    )
      $("#val").value = t === v.type ? v.value : "";
    $("#val").dataset.type = t;
    $("#val").parentElement.hidden = false;
    $("#keyEditor").hidden = t !== "Keys";
    const action = t === "Click" && v.selector?.Action;
    if (action) $("#val").value = action;
    else if ($("#val").readOnly) $("#val").value = "";
    $("#val").readOnly = !!action;
    $(".browse").hidden = t !== "Launch";
    $("#val").parentElement.querySelector("span").textContent = action
      ? "Control action"
      : webActions[t]?.[0] || "Value";
    $("#hint").textContent =
      webActions[t]?.[1] ||
      {
        Close:
          "Enter a process such as notepad. Ambiguous matches warn and continue. Save prompts stay open.",
        "Find Window":
          "Choose an application and save its matching window for subsequent steps.",
        Launch: "Choose an .exe or type notepad, calc, explorer or mspaint",
        Scroll: "x,y,wheel delta,direction — 500,300,-120,vertical",
        Drag: "Button and timed points — left:[[500,300,0],[600,300,400]]",
        Click: action
          ? targetDescription(v) +
            " · Runs directly without moving the pointer. Record again to change the control."
          : "Screen pixels, e.g. 500,300,left",
        Text: "Literal text. Stored locally in plain text.",
        Wait: "Milliseconds (0–600000)",
      }[t] ||
      "Process name without .exe, e.g. notepad";
    if (t === "Keys") shortcutEditor($("#val"));
    const webHelp =
      isWeb(t) && t !== "Web open"
        ? "<p>Use CSS (e.g. #search), text:Next, label:Name or placeholder:Search. Choose one match.</p>"
        : "";
    $("#extra").innerHTML =
      webHelp +
      (inputStep(t)
        ? field("Target process", input("target", v.app)) +
          (!action && v.selector && v.type === t
            ? field(
                esc(targetDescription(v)),
                '<input id="useElement" type="checkbox" checked>',
              ) +
              "<p>Uses the recorded position within this control. Uncheck to use the screen coordinates above instead.</p>"
            : "")
        : cond({ type: t })
          ? ["yes", "no"]
              .map((k) =>
                field(
                  k === "yes" ? "Then" : "Otherwise",
                  choice(
                    k,
                    [
                      "Continue",
                      ...types.slice(0, 6),
                      "Wait",
                      "Web open",
                      "Web click",
                      "Web wait",
                      "Web read",
                      "Web scroll",
                    ],
                    v[k]?.type,
                  ) + input(k + "v", v[k]?.value),
                ),
              )
              .join("")
          : webActions[t]?.[2]
            ? field(webActions[t][2], input("argument", v.argument))
            : "");
    if (action) $("#target").readOnly = true;
    $("#window-editor").innerHTML = targetOptions(t, t === v.type ? v : {});
    setupWindowEditor(t, v);
  }
  $("#kind").onchange = hints;
  hints();
}
function modeControl() {
  return (
    '<select aria-label="Playback mode" id="playbackMode" data-change="' +
    act((x) => {
      current.background = x.value === "Background";
      save();
      render();
    }) +
    '"><option>Foreground</option><option ' +
    (current.background ? "selected" : "") +
    ">Background</option></select>"
  );
}
// Compile an isolated copy so switching modes never rewrites recorded steps.
function backgroundPlan(source) {
  const steps = structuredClone(source);
  let fieldTarget;
  function validate(step, n) {
    if (!step) return;
    function fail(reason) {
      throw Error("Step " + n + " · " + reason);
    }
    if (step.recovery) validate(step.recovery, n);
    if (step.type === "Wait" || step.type === "Find Window") return;
    if (isWeb(step.type) && !cond(step)) {
      fieldTarget = null;
      return;
    }
    if (cond(step)) {
      fieldTarget = null;
      validate(step.yes, n);
      validate(step.no, n);
      fieldTarget = null;
      return;
    }
    if (step.type === "Focus") {
      step.skip = true;
      fieldTarget = null;
      return;
    }
    if (!["Click", "Scroll", "Text", "Keys"].includes(step.type))
      fail(step.type + " requires Foreground mode.");
    if (!step.app) fail("Missing target application.");
    if (step.type === "Keys") {
      if (!shortcutLabel(step.value))
        fail("Record one shortcut per Keys step or use Foreground mode.");
    }
    if (step.type === "Text" || step.type === "Keys") {
      if (step.type === "Keys" && fieldTarget?.app !== step.app) {
        fieldTarget = null;
        return;
      }
      if (!fieldTarget || fieldTarget.app !== step.app)
        fail("Record a click on the destination text field before Text.");
      if (
        !step.rule ||
        (step.rule.mode === "Unique" &&
          !step.rule.title &&
          !step.rule.pid &&
          !step.rule.handle &&
          !step.rule.path &&
          !step.rule.kind)
      )
        step.rule = fieldTarget.rule;
      if (
        step.type === "Text" ||
        step.rule === fieldTarget.rule ||
        (step.rule?.mode === fieldTarget.rule?.mode &&
          (step.rule?.number || 1) === (fieldTarget.rule?.number || 1) &&
          step.rule?.ref === fieldTarget.rule?.ref &&
          step.rule?.identity?.handle === fieldTarget.rule?.identity?.handle &&
          JSON.stringify(windowQuery(step)) ===
            JSON.stringify(windowQuery(fieldTarget)))
      )
        step.selector = fieldTarget.selector;
      return;
    }
    fieldTarget = null;
    if (!step.selector)
      fail("Re-record this action on a UI Automation control.");
    if (step.type === "Click") {
      if (!step.selector.Action && !step.value.endsWith(",left"))
        fail("Only left clicks are supported in Background mode.");
      if (/^(Edit$|RichEdit)/i.test(step.selector.Class)) {
        fieldTarget = step;
        step.skip = true;
      }
    }
  }
  steps.forEach((s, i) => validate(s, i + 1));
  if (!steps.some((s) => !s.skip))
    throw Error(
      "No background actions. Add Text or Keys after a recorded field click.",
    );
  return steps;
}
function backgroundHint(steps) {
  try {
    backgroundPlan(steps);
    if (steps.some((s) => s.type === "Keys"))
      return "Background Keys supports Windows menu shortcuts, standard edit commands and configured OBS hotkeys. Other shortcuts require Foreground.";
    if (
      steps.some((s) => s.app === "obs64" && s.selector?.Label === "Transition")
    )
      return "OBS Transition uses the local WebSocket server. Configure it in Settings and leave Studio Mode on.";
    if (steps.some((s) => isWeb(s.type)))
      return "Browser steps use a private headless Edge session. Start with Web open. Web read saves results to Activity.";
    return "Keep target apps open behind your work. Focus steps are skipped. Text appends to the end of the last recorded Windows edit field.";
  } catch (e) {
    return "Cannot run in background · " + e.message;
  }
}
function foreground(steps) {
  return steps.some(
    (s) =>
      inputStep(s.type) ||
      ["Focus", "Launch", "Restore", "Maximize", "Close"].includes(s.type) ||
      foreground([s.yes, s.no, s.recovery].filter(Boolean)),
  );
}
async function run(item) {
  if (
    active ||
    rec ||
    modal.open ||
    ["verifying", "installing"].includes(updateState.phase)
  )
    return toast("Finish the current task first");
  if (!item.steps.length) return studio(item);
  let job = (active = {
    item,
    background: !!item.background,
    index: 0,
    start: Date.now(),
    warnings: [],
    output: [],
    steps: structuredClone(item.steps),
  });
  call("busy", true);
  render();
  let result = "Completed";
  async function wait(n) {
    while (n > 0 || job.paused) {
      if (job.stop) throw Error("Stopped");
      let t = Math.min(60, n || 60);
      await new Promise((r) => setTimeout(r, t));
      if (!job.paused) n -= t;
    }
  }
  const execute = createRunner(job, call, wait, askWindow);
  try {
    if (job.background) job.steps = backgroundPlan(job.steps);
    else if (foreground(job.steps)) {
      if (!stopKey) throw Error("No emergency shortcut available");
      toast("Foreground run in 2 seconds · " + stopKey + " stops");
      await wait(2000);
    }
    for (let s of job.steps) {
      if (page === "Activity") render();
      await execute(s);
      job.index++;
    }
    if (job.stop) result = "Stopped";
    else if (job.warnings.length) result = "Completed with warnings";
  } catch (e) {
    result = job.stop
      ? "Stopped"
      : "Step " + (job.index + 1) + " · " + e.message;
  }
  await call("busy", false);
  runHistory.unshift({
    warnings: job.warnings,
    output: job.output,
    name: item.name,
    time: new Date(job.start).toLocaleString(),
    result,
    id: item.id,
    duration: Math.ceil((Date.now() - job.start) / 1000),
  });
  runHistory.length = Math.min(100, runHistory.length);
  active = null;

  render();
  toast(item.name + " · " + result, resultTone(result));
}
function stop() {
  if (rec) finish();
  if (active) {
    active.stop = true;
    $(".window-question")?.close();
    call("cancel");
  }
}
function activity() {
  return `<section><h2>Activity</h2><div class="panel"><h3>Running (${active ? 1 : 0})</h3>${
    active
      ? `<div class="row">${esc(active.item.name)} · ${active.background ? "Background" : "Foreground"} <progress max="${active.steps.length}" value="${active.index}"></progress> ${active.index} / ${active.steps.length}<em></em>${B(
          active.paused ? "Resume" : "Pause",
          () => {
            active.paused = !active.paused;
            render();
          },
        )}${B("Stop", stop)}</div>`
      : "No active workflows"
  }</div><div class="panel"><h3>Run history · This session</h3>${runHistory.length ? "" : "<p>No recent runs to show.</p>"}${runHistory
    .map(
      (h) =>
        `<div class="row log"><strong>${esc(h.name)}</strong> ${esc(h.time)}　${h.duration}s <em></em><span class="result ${resultTone(h.result)}">${esc(h.result)}</span>${h.warnings?.length ? B("Warnings", () => popup("Run warnings", h.warnings.map((text) => "<p>" + esc(text) + "</p>").join(""), () => modal.close(), "Done")) : ""}${h.output?.length ? B("Results", () => popup("Browser results", h.output.map((text) => "<p>" + esc(text) + "</p>").join(""), () => modal.close(), "Done")) : ""}${B(
          "Open",
          () => {
            let t = all().find((t) => t.id === h.id);
            if (t) studio(t);
            else toast("Workflow removed");
          },
        )}</div>`,
    )
    .join("")}</div></section>`;
}
function toggle(name, obj, k) {
  return field(
    name,
    `<input type="checkbox" ${obj[k] ? "checked" : ""} data-change="${act(
      (x) => {
        obj[k] = x.checked;
        save();
      },
    )}">`,
  );
}
async function configureObs() {
  const saved = await call("obs-settings").catch(() => null);
  popup(
    "OBS Studio",
    "<p>In OBS, open Tools → WebSocket Server Settings. Enable the server and authentication. Use Show Connect Info to find the password.</p>" +
      field("Local port", input("obsPort", saved?.port ?? 4455, "number")) +
      field(
        saved ? "Replace password" : "Server password",
        input("obsPassword", "", "password"),
      ) +
      "<p>Windows encrypts the password on this PC. LumaFlow connects only to the selected local OBS instance.</p>" +
      (saved
        ? B("Forget connection", async () => {
            await call("obs-settings", null);
            modal.close();
            toast("OBS connection removed");
          })
        : ""),
    async () => {
      try {
        await call("obs-settings", {
          port: Number($("#obsPort").value),
          password: $("#obsPassword").value,
        });
        modal.close();
        toast("OBS connection saved");
      } catch (e) {
        alert(e.message);
      }
    },
  );
  const password = $("#obsPassword");
  modal.addEventListener(
    "close",
    () => {
      password.value = "";
    },
    { once: true },
  );
}
let updateState = { phase: "disabled" };
function paintUpdates() {
  const { phase, next, version, automatic, portable, percent } = updateState;
  const ready = phase === "ready" || phase === "portable";
  const badge = $(".update-badge");
  if (badge) {
    badge.hidden = !ready;
    badge.textContent = "Update " + next + " available";
  }
  if (!$("#updateStatus")) return;
  $("#appVersion").textContent = version
    ? "LumaFlow " + version + (portable ? " · Portable" : "")
    : "LumaFlow";
  $("#updateStatus").textContent = {
    disabled: "Updates are disabled in development and test builds.",
    idle: automatic
      ? "Checks on startup and every six hours."
      : "Automatic checks are off.",
    checking: "Checking GitHub for updates…",
    current: "You’re up to date.",
    downloading: "Downloading " + next + " · " + percent + "%",
    portable:
      "Version " +
      next +
      " is available. Download the portable file and replace the old copy after closing LumaFlow.",
    ready:
      "Version " + next + " is ready. Restart when you’re finished working.",
    verifying: "Verifying download…",
    installing: "Restarting LumaFlow…",
    error: "Update failed. Check your connection and try again.",
  }[phase];
  $("#updateProgress").hidden = phase !== "downloading";
  $("#updateProgress").value = percent || 0;
  $("#updateControls").hidden = phase === "disabled";
  $("#automaticUpdates").checked = !!automatic;
  $("#automaticUpdates").onchange = async (e) => {
    try {
      await call("update-automatic", e.target.checked);
    } catch {
      paintUpdates();
      toast("Could not save update preferences");
    }
  };
  const button = $("#checkUpdates");
  button.textContent = ready
    ? portable
      ? "Download portable"
      : "Restart and install"
    : "Check for updates";
  button.disabled = !ready && !["idle", "error", "current"].includes(phase);
  button.onclick = async () => {
    try {
      if (!ready) return await call("update-check");
      if (active || rec || !(await call("update-install")))
        toast("Finish any running workflow or recording before updating.");
    } catch {
      toast("Could not start the update.");
    }
  };
}
function settings() {
  return `<section class="settings-page"><h2>Settings</h2><div class="settings-cards"><div class="panel"><h3>${I("download")} Updates</h3><strong id="appVersion"></strong>
    <p role="status" id="updateStatus"></p><progress id="updateProgress" max="100" hidden></progress>
    <div id="updateControls" hidden>${field("Check automatically", '<input type="checkbox" id="automaticUpdates">')}<button id="checkUpdates"></button></div>
    </div><div class="panel"><h3>${I("sliders-horizontal")} Editor</h3>${toggle("Open in Advanced mode by default", db, "advanced")}<h3>Mini Deck</h3>${toggle("Always on top", db, "top")}${toggle("Show deck tabs", db, "tab")}${field(
      "Opacity",
      `<input type="range" min="40" value="${db.opacity}" data-change="${act(
        (x) => {
          db.opacity = +x.value;
          save();
        },
      )}">`,
    )}</div><div class="panel"><h3>${I("video")} OBS Studio</h3><p>Run recorded Studio Mode transitions in the background without changing focus.</p>${B("Configure OBS", configureObs)}</div><div class="panel"><h3>${I("shield-check")} Privacy</h3><p>Activity clears when you close LumaFlow. Workflows stay saved on this PC. Avoid secrets in text steps.</p>${B(
      "Clear run history",
      () => {
        runHistory.length = 0;
        toast("Run history cleared");
      },
    )}</div></div></section>`;
}
function overlay() {
  return `<div class="row">${brand} <b style="color:#ff525d">${paused ? "Paused" : "● Recording"}</b> <span id="count"></span><em></em>${B(paused ? "Resume" : "Pause", pause, "blue")}${B("■ Stop", stop, "red")}</div><div class="row">Mouse & shortcuts · Type below for the last clicked app<em></em>F8 Pause　 F9 Stop</div><div class="row"><input id="literal" maxlength="2000" placeholder="Text to send and record · never enter passwords">${B("Send text", sendText, "blue")}</div>`;
}
async function sendText() {
  const session = rec;
  const value = $("#literal").value;
  if (!session || paused || !value) return;
  if (!session.app) return alert("Click a target text field first.");
  const action = {
    type: "Text",
    value,
    app: session.app,
    rule: session.targetWindow ? recordedRule(session.targetWindow) : undefined,
  };
  await pause();
  try {
    await call("action", {
      type: "Focus",
      value: action.app,
      window: session.targetWindow,
    });
    if (rec !== session) return;
    await call("action", { ...action, window: session.targetWindow });
    session.steps.push(action);
  } catch (e) {
    alert("Text was not recorded. " + e.message);
  } finally {
    if (rec === session && paused) await pause();
  }
}
async function record(target) {
  if (active || rec) return;
  if (
    !confirm(
      "Record window titles, executable paths, clicks, drags, scrolling, navigation and common shortcuts across apps? Use Send text in the overlay for literal text. Avoid private windows. F8 pauses, F9 ends. Normal typing is omitted.",
    )
  )
    return;
  rec = { target, steps: [], start: Date.now() };
  paused = false;
  await call("size", "record", 750, 126);
  render();
  timer = setInterval(() => {
    if ($("#count") && rec)
      $("#count").textContent =
        Math.floor((Date.now() - rec.start) / 1000) +
        "s · " +
        rec.steps.length +
        " steps";
  }, 150);
  if (!(await call("record"))) {
    finish();
    alert("Recording shortcuts unavailable");
  }
}
async function pause() {
  if (!rec || rec.finishing || rec.switching) return;
  const session = rec;
  session.switching = true;
  if (!paused) {
    await call("pause");
    paused = true;
  } else {
    paused = !(await call("record"));
    if (paused) toast("Could not restart recorder");
  }
  session.switching = false;
  session.last = null;
  render();
}
async function finish() {
  if (!rec || rec.finishing) return;
  let data = rec;
  data.finishing = true;
  clearInterval(timer);
  await call("end");
  rec = null;
  await call("size", "full");
  if (!data.steps.length) {
    render();
    return;
  }
  let t = data.target || sample("Recording " + (D().items.length + 1), 8, "");
  if (!data.target) {
    t.steps = [];
    D().items.push(t);
  }
  t.steps.push(...data.steps);
  save();
  studio(t);
}
function handleEvent(event, x) {
  if (event === "updates") {
    updateState = x;
    paintUpdates();
    return;
  }
  if (event === "shortcut") {
    stopKey = x;
    let b = $(".emergency");
    if (b) b.textContent = "Stop all　 " + x;
  }
  if (event === "run" && !rec && page !== "Welcome" && !editing) {
    let t = all().find((t) => t.id === x);
    if (t) run(t);
  }
  if (event === "stop") stop();
  if (event === "pause") pause();
  if (event === "capture" && rec && !paused) {
    let now = Date.now();
    let gap = now - rec.last - (x.duration || 0);
    if (rec.last && gap > 150)
      rec.steps.push({ type: "Wait", value: String(gap) });
    let last = rec.steps.at(-1);
    if (
      x.type === "Scroll" &&
      last?.type === "Scroll" &&
      JSON.stringify(last.selector) === JSON.stringify(x.selector) &&
      (!x.window || x.window.handle === rec.handle) &&
      last.app === x.app &&
      gap <= 100
    ) {
      const a = last.value.split(","),
        b = x.value.split(",");
      if (
        a[0] === b[0] &&
        a[1] === b[1] &&
        a[3] === b[3] &&
        Number(a[2]) * Number(b[2]) > 0
      ) {
        a[2] = Number(a[2]) + Number(b[2]);
        last.value = a.join(",");
        rec.last = now;
        return;
      }
    }
    rec.last = now;
    const window = x.window;
    delete x.window;
    if (window) {
      x.rule = recordedRule(window);
      rec.targetWindow = window;
    }
    if (rec.app !== x.app || (window && rec.handle !== window.handle)) {
      rec.handle = window?.handle;
      rec.targetWindow = window;
      rec.steps.push({ type: "Focus", value: x.app, rule: x.rule });
      rec.app = x.app;
    }
    rec.steps.push(x);
  }
}
host.on(handleEvent);
call("update-status").then((state) => handleEvent("updates", state));
if (db.ready) persist();
render();
