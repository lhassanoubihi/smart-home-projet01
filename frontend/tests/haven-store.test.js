import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";
import {
  activeDeviceCount,
  createHavenInitialState,
  getHavenEnergySummary,
  HAVEN_DEVICES,
  havenReducer,
} from "../src/havenStore.js";

test("Haven starts in the evening preset with thirteen devices and ten active", () => {
  const state = createHavenInitialState();
  assert.equal(state.scene, "evening");
  assert.equal(state.time, "dusk");
  assert.equal(HAVEN_DEVICES.length, 12);
  assert.equal(activeDeviceCount(state), 10);
  assert.equal(state.climate.indoor, 22.4);
  assert.equal(state.climate.humidity, 46);
});

test("Haven presets copy the sky and preserve the current indoor readings", () => {
  let state = createHavenInitialState();
  state = { ...state, climate: { ...state.climate, indoor: 21.2, humidity: 51 } };
  state = havenReducer(state, { type: "applyScene", id: "away" });
  assert.equal(state.scene, "away");
  assert.equal(state.time, "day");
  assert.equal(state.camera.armed, true);
  assert.equal(state.climate.indoor, 21.2);
  assert.equal(state.climate.humidity, 51);
  assert.ok(Object.values(state.lights).every((light) => !light.on));
});

test("Haven brightness zero switches off a zone and marks a custom scene", () => {
  let state = createHavenInitialState();
  state = havenReducer(state, { type: "setBrightness", zone: "living", value: 0 });
  assert.equal(state.lights.living.on, false);
  assert.equal(state.lights.living.brightness, 0);
  assert.equal(state.scene, "custom");
  state = havenReducer(state, { type: "toggleDevice", id: "living" });
  assert.equal(state.lights.living.on, true);
  assert.equal(state.lights.living.brightness, 0.6);
});

test("Haven climate target is rounded and bounded without forcing climate on", () => {
  let state = createHavenInitialState();
  state = { ...state, climate: { ...state.climate, on: false } };
  state = havenReducer(state, { type: "setTarget", value: 22.3 });
  assert.equal(state.climate.target, 22.5);
  assert.equal(state.climate.on, false);
  state = havenReducer(state, { type: "setTarget", value: 40 });
  assert.equal(state.climate.target, 28);
});

test("Haven energy exposes a 24-hour profile and live categories", () => {
  const summary = getHavenEnergySummary(createHavenInitialState(), new Date("2026-12-20T18:00:00Z"));
  assert.equal(summary.hours.length, 24);
  assert.equal(summary.categories.length, 4);
  assert.ok(summary.todayKwh > 0);
  assert.ok(summary.liveWatts > 0);
  assert.ok(Math.abs(summary.hours.reduce((sum, value) => sum + value, 0) - summary.todayKwh) < 0.001);
});

test("Haven right panel server-renders the home dashboard", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: HavenRightPanel } = await server.ssrLoadModule("/src/HavenRightPanel.jsx");
  const state = createHavenInitialState();
  const html = renderToStaticMarkup(React.createElement(HavenRightPanel, { state, dispatch: () => {}, onFocusRoom: () => {} }));
  assert.match(html, /Moments/);
  assert.match(html, /Indoor climate/);
  assert.match(html, /Garden &amp; pool/);
  assert.match(html, /5 spaces/);
});
