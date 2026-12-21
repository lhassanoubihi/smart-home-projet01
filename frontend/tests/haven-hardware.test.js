import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import {
  applyDemoBadge,
  createDemoSnapshot,
  DEMO_RFID_CARDS,
} from "../src/demo.js";

const NOW = new Date("2026-12-19T18:00:00Z");

test("demo RFID fixtures grant active badges without changing denied door state", () => {
  const initial = createDemoSnapshot(NOW);
  assert.equal(initial.device.state.actuators.door, "closed");
  assert.equal(DEMO_RFID_CARDS.length, 3);

  const resident = applyDemoBadge(initial, " 01:02:03:04 ", NOW);
  assert.equal(resident.rfid.granted, true);
  assert.equal(resident.rfid.role, "resident");
  assert.equal(resident.snapshot.device.state.actuators.door, "open");

  const revoked = applyDemoBadge(resident.snapshot, "55:66:77:88", NOW);
  assert.equal(revoked.rfid.granted, false);
  assert.equal(revoked.rfid.role, "invite");
  assert.equal(revoked.snapshot.device.state.actuators.door, "open");

  const unknown = applyDemoBadge(revoked.snapshot, "not-a-card", NOW);
  assert.equal(unknown.rfid.granted, false);
  assert.equal(unknown.rfid.role, "unknown");
  assert.equal(unknown.snapshot.device.state.actuators.door, "open");
});

test("Haven hardware actions update the local snapshot and synchronize access state", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { useHome } = await server.ssrLoadModule("/src/store.ts");

  let state = useHome.getState();
  assert.equal(state.commandHardware("fan", "on"), true);
  state = useHome.getState();
  assert.equal(state.hardware.snapshot.device.state.actuators.fan, "on");

  assert.equal(state.simulateRfid("01:02:03:04"), true);
  state = useHome.getState();
  assert.equal(state.hardware.rfid.granted, true);
  assert.equal(state.hardware.snapshot.device.state.actuators.door, "open");
  assert.equal(state.gate.locked, false);

  const doorBeforeDeniedBadge = state.hardware.snapshot.device.state.actuators.door;
  assert.equal(state.simulateRfid("55:66:77:88"), false);
  state = useHome.getState();
  assert.equal(state.hardware.rfid.granted, false);
  assert.equal(state.hardware.snapshot.device.state.actuators.door, doorBeforeDeniedBadge);
});

test("the Haven Hardware tab server-renders the shared catalog and controls", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: RightPanel } = await server.ssrLoadModule("/src/components/RightPanel.tsx");
  const { useHome } = await server.ssrLoadModule("/src/store.ts");
  useHome.getState().setTab("hardware");
  const html = renderToStaticMarkup(React.createElement(RightPanel, {
    state: useHome.getState(),
    onFocusRoom: () => {},
  }));

  assert.match(html, /id="tab-hardware"/);
  assert.equal((html.match(/data-esp32-sensor=/g) || []).length, 8);
  assert.match(html, /data-wire-count="24"/);
  assert.equal((html.match(/Simulate badge/g) || []).length, 3);
  assert.match(html, /Modules intelligents/);
});
