import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

async function loadFrontend(t) {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  return server;
}

test("Haven login and floating assistant have distinct SSR markup", async (t) => {
  const server = await loadFrontend(t);
  const { default: HavenLogin } = await server.ssrLoadModule("/src/components/HavenLogin.tsx");
  const { default: HavenChat } = await server.ssrLoadModule("/src/components/HavenChat.tsx");
  const login = renderToStaticMarkup(React.createElement(HavenLogin, {
    session: null,
    onAuthenticated: () => {}, onOpenHaven: () => {}, onOpenLegacy: () => {}, onLogout: () => {},
  }));
  assert.match(login, /Connexion Haven/);
  assert.match(login, /haven-username/);
  assert.match(login, /contexte legacy séparé/);
  const chat = renderToStaticMarkup(React.createElement(HavenChat, { session: null }));
  assert.match(chat, /AI agent/);
  assert.match(chat, /Démo locale/);
  assert.match(chat, /haven-chat-composer/);
});

test("Haven API uses its own login route and session storage key", async (t) => {
  const server = await loadFrontend(t);
  const api = await server.ssrLoadModule("/src/havenApi.ts");
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const values = new Map();
  let requestedUrl = "";
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  };
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return { ok: true, json: async () => ({ token: "haven-token", username: "admin", role: "admin" }) };
  };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = previousFetch;
  });
  const session = await api.loginHaven("admin", "haven1234");
  assert.equal(session.token, "haven-token");
  assert.equal(requestedUrl, "/haven-api/api/auth/login");
  assert.ok(values.has("haven-session"));
  assert.equal(values.has("smart-home-session"), false);
  assert.equal(api.getHavenSession().token, "haven-token");
  api.clearHavenSession();
  assert.equal(api.getHavenSession(), null);
});

test("local Haven chat answers sensors and applies catalog commands", async (t) => {
  const server = await loadFrontend(t);
  const { useHome, deviceIsOn } = await server.ssrLoadModule("/src/store.ts");
  const { answerLocalHaven, applyHavenChatCommand } = await server.ssrLoadModule("/src/havenChat.ts");
  const state = useHome.getState();
  const temperature = answerLocalHaven("Quelle est la température ?", state);
  assert.match(temperature.message, /température intérieure/);
  assert.equal(temperature.command, null);
  if (!deviceIsOn(useHome.getState(), "pool")) useHome.getState().toggleDevice("pool");
  const before = deviceIsOn(useHome.getState(), "pool");
  const reply = answerLocalHaven("Éteins le pool", useHome.getState());
  assert.equal(reply.command.device_id, "pool");
  assert.equal(reply.command.value, "off");
  assert.equal(applyHavenChatCommand(reply.command, false), true);
  assert.equal(deviceIsOn(useHome.getState(), "pool"), !before);
  useHome.getState().toggleDevice("pool");
});

test("Haven chat applies exact gate and shades values, including partial shades", async (t) => {
  const server = await loadFrontend(t);
  const { useHome } = await server.ssrLoadModule("/src/store.ts");
  const { applyHavenChatCommand } = await server.ssrLoadModule("/src/havenChat.ts");

  useHome.getState().applyScene("evening");
  assert.equal(useHome.getState().shades.open, 0.65);
  assert.equal(applyHavenChatCommand({ device_id: "shades", value: "closed" }, false), true);
  assert.equal(useHome.getState().shades.open, 0);

  useHome.getState().setShadesOpen(0.2);
  assert.equal(applyHavenChatCommand({ device_id: "shades", value: "closed" }, false), true);
  assert.equal(useHome.getState().shades.open, 0);
  assert.equal(applyHavenChatCommand({ device_id: "shades", value: "open" }, false), true);
  assert.equal(useHome.getState().shades.open, 1);

  assert.equal(useHome.getState().gate.locked, true);
  assert.equal(applyHavenChatCommand({ device_id: "gate", value: "unlocked" }, false), true);
  assert.equal(useHome.getState().gate.locked, false);
  assert.equal(applyHavenChatCommand({ device_id: "gate", value: "locked" }, false), true);
  assert.equal(useHome.getState().gate.locked, true);
});
