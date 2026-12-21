import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

test("legacy floating chat reuses the demo assistant and respects its feature flag", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: LegacyFloatingChat } = await server.ssrLoadModule("/src/LegacyFloatingChat.jsx");
  const { default: AssistantPanel } = await server.ssrLoadModule("/src/AssistantPanel.jsx");
  const props = {
    session: { demo: true, role: "resident", username: "Alex" },
    device: {}, measurements: {}, actuators: {}, enabled: true,
    onCommand: () => {}, onScenario: () => {},
  };
  const launcher = renderToStaticMarkup(React.createElement(LegacyFloatingChat, props));
  assert.match(launcher, /legacy-chat-launcher/);
  assert.match(launcher, /AI agent/);
  assert.equal(renderToStaticMarkup(React.createElement(LegacyFloatingChat, { ...props, enabled: false })), "");
  const floating = renderToStaticMarkup(React.createElement(AssistantPanel, { ...props, floating: true, onClose: () => {} }));
  assert.match(floating, /legacy-ai-chat/);
  assert.match(floating, /SIMULATION LOCALE/);
  assert.match(floating, /legacy-floating-message/);
  assert.match(floating, /Assistant de la villa/);
});
