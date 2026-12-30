(async () => {
  function action(type, value, argument) {
    return { type: "Web " + type, value, argument };
  }
  async function verify(name, steps, expected) {
    await run({ name, background: true, steps });
    const h = db.history[0];
    if (h.result !== "Completed" || !expected.test(h.output.join(" ")))
      throw Error(name + " " + h.result + " " + JSON.stringify(h.output));
    return name + " passed";
  }
  const results = [];
  results.push(
    await verify(
      "Python.org",
      [
        action("open", "https://www.python.org/"),
        action("click", "#about > a"),
        action("wait", "h1"),
        action("read", "h1"),
      ],
      /Python/i,
    ),
  );
  results.push(
    await verify(
      "Wikipedia",
      [
        action("open", "https://www.wikipedia.org/"),
        action("fill", "#searchInput", "Automation"),
        action("press", "#searchInput", "Enter"),
        action("wait", "#firstHeading"),
        {
          type: "If web visible",
          value: "#firstHeading",
          yes: action("read", "#firstHeading"),
        },
      ],
      /Automation/i,
    ),
  );
  results.push(
    await verify(
      "Selenium form",
      [
        action("open", "https://www.selenium.dev/selenium/web/web-form.html"),
        action("fill", "[name=my-text]", "LumaFlow"),
        action("select", "[name=my-select]", "Two"),
        action("read", "[name=my-select] option:checked"),
      ],
      /Two/,
    ),
  );
  results.push(
    await verify(
      "TodoMVC",
      [
        action("open", "https://demo.playwright.dev/todomvc/"),
        action("fill", ".new-todo", "LumaFlow sample"),
        action("press", ".new-todo", "Enter"),
        action("click", ".toggle"),
        action("scroll", ".completed label"),
        action("read", ".completed label"),
      ],
      /LumaFlow sample/,
    ),
  );
  nav("Activity");
  document.querySelector(".log button").click();
  if (!modal.textContent.includes("LumaFlow sample"))
    throw Error("Missing activity output");
  modal.close();
  const pending = run({
    name: "Test stop",
    background: true,
    steps: [
      action("open", "https://www.python.org/"),
      action("wait", "#never-present-lumaflow"),
    ],
  });
  for (let i = 0; active && active.index === 0 && i < 400; i++)
    await new Promise((r) => setTimeout(r, 100));
  if (active?.index !== 1) throw Error("Did not reach pending browser wait");
  await new Promise((r) => setTimeout(r, 200));
  stop();
  await pending;
  if (db.history[0].result !== "Stopped") throw Error("Failed cancellation");
  results.push("Stop passed");
  return results.join(", ");
})();
