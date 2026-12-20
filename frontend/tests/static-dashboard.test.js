import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function element(tagName = "div") {
  return {
    tagName: tagName.toUpperCase(),
    children: [],
    classList: { toggle() {} },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    add(child) { this.children.push(child); },
  };
}

function loadDashboard() {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    createElement: element,
  };
  class Option {
    constructor(text, value) { this.text = text; this.value = value; }
  }
  const context = vm.createContext({
    document,
    Option,
    console,
    fetch: async () => { throw new Error("fetch not expected in this test"); },
    setInterval: () => 0,
    clearInterval: () => {},
  });
  const html = readFileSync(new URL("../../backend/static/index.html", import.meta.url), "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, "script inline du tableau de bord statique");
  vm.runInContext(script, context);
  return { context, elements };
}

function buttonsById(elements) {
  const result = new Map();
  function visit(item) {
    if (item.id) result.set(item.id, item);
    item.children?.forEach(visit);
  }
  visit(elements.get("cmds"));
  return result;
}

test("static dashboard keeps invite rights limited to the legacy salon aliases", () => {
  const { context, elements } = loadDashboard();
  vm.runInContext('role = "invite"; features = { garden: false }; buildCmds();', context);
  const buttons = buttonsById(elements);
  assert.equal(buttons.get("c-led-on").disabled, false);
  assert.equal(buttons.get("c-light_salon-on").disabled, false);
  for (const id of ["c-light_cuisine-on", "c-fan-on", "c-door-open", "c-pump-on", "c-mode-auto"]) {
    assert.equal(buttons.get(id).disabled, true, id);
  }
});

test("static dashboard disables only the garden command when its module is off", () => {
  const { context, elements } = loadDashboard();
  vm.runInContext('role = "admin"; features = { garden: false }; buildCmds();', context);
  const buttons = buttonsById(elements);
  assert.equal(buttons.get("c-light_cuisine-on").disabled, false);
  assert.equal(buttons.get("c-fan-on").disabled, false);
  assert.equal(buttons.get("c-pump-on").disabled, true);
});
