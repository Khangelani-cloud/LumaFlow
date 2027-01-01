// Keep the workflow value compatible with existing SendKeys steps.
const namedKeys = {
  Enter: "ENTER",
  Tab: "TAB",
  Escape: "ESC",
  Backspace: "BACKSPACE",
  Delete: "DELETE",
  Insert: "INSERT",
  Home: "HOME",
  End: "END",
  PageUp: "PGUP",
  PageDown: "PGDN",
  ArrowLeft: "LEFT",
  ArrowRight: "RIGHT",
  ArrowDown: "DOWN",
  ArrowUp: "UP",
};
const functionKey = /^F(?:[1-9]|1[0-6])$/;
function shortcutLabel(value) {
  const parts = /^([+^%]*)([a-z0-9` ]|\{[A-Z0-9]+\})$/.exec(value);
  if (!parts || new Set(parts[1]).size !== parts[1].length) return "";
  const [, mods, key] = parts;
  const code = key.slice(1, -1);
  let label = key === " " ? "Space" : key.toUpperCase();
  if (code) {
    const name = Object.keys(namedKeys).find((k) => namedKeys[k] === code);
    if (!name && !functionKey.test(code)) return "";
    label = name?.replace("Arrow", "") ?? code;
  }
  return [
    mods.includes("^") && "Ctrl",
    mods.includes("%") && "Alt",
    mods.includes("+") && "Shift",
    label,
  ]
    .filter(Boolean)
    .join(" + ");
}
function shortcutEditor(value) {
  const display = $("#shortcut");
  const raw = value.parentElement;
  const manual = $("#manualKeys");
  function update() {
    display.value = shortcutLabel(value.value);
    raw.hidden = !manual.checked;
    display.parentElement.hidden = manual.checked;
    $("#hint").textContent = manual.checked
      ? "Windows SendKeys syntax, e.g. ^s or {ENTER}. Use Foreground for sequences."
      : "Click the field and press a shortcut. Press another to replace it. F12 is reserved for Stop.";
  }
  manual.checked = !!value.value && !shortcutLabel(value.value);
  manual.onchange = () => {
    if (!manual.checked && !shortcutLabel(value.value)) value.value = "";
    update();
    (manual.checked ? value : display).focus();
  };
  display.onkeydown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || ["Control", "Alt", "Shift"].includes(e.key)) return;
    const name = namedKeys[e.key] || (functionKey.test(e.key) && e.key);
    // Some layouts report a dead key, and Shift + Backquote reports a tilde.
    // SendKeys treats a literal tilde as Enter, so store Shift and the base key.
    const key =
      e.key === "`" ||
      (e.code === "Backquote" &&
        (e.key === "Dead" || (e.key === "~" && e.shiftKey)))
        ? "`"
        : name
          ? "{" + name + "}"
          : /^[a-zA-Z0-9 ]$/.test(e.key)
            ? e.key.toLowerCase()
            : /^Digit\d$/.test(e.code)
              ? e.code.at(-1)
              : "";
    if (
      !key ||
      e.metaKey ||
      e.key === "F12" ||
      e.getModifierState("AltGraph")
    ) {
      $("#hint").textContent =
        "Shortcut unavailable. Try a letter, number, backtick, navigation or function key.";
      return;
    }
    value.value =
      (e.ctrlKey ? "^" : "") +
      (e.altKey ? "%" : "") +
      (e.shiftKey ? "+" : "") +
      key;
    update();
    display.blur();
  };
  update();
}
