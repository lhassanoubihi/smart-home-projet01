import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

test("the typed Zustand store applies scenes, controls and energy derivations", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { useHome, DEVICES, activeDeviceCount, deviceIsOn } = await server.ssrLoadModule("/src/store.ts");
  const { getEnergySummary } = await server.ssrLoadModule("/src/energy.ts");
  let state = useHome.getState();
  assert.equal(state.scene, "evening");
  assert.equal(state.time, "dusk");
  assert.equal(DEVICES.length, 13);
  assert.equal(activeDeviceCount(state), 10);

  state.applyScene("cinema");
  state = useHome.getState();
  assert.equal(state.scene, "cinema");
  assert.equal(state.time, "night");
  assert.equal(state.lights.kitchen.on, false);
  assert.equal(state.camera.armed, false);

  state.setBrightness("living", 0);
  state = useHome.getState();
  assert.equal(state.scene, "custom");
  assert.equal(state.lights.living.on, false);
  assert.equal(deviceIsOn(state, "living"), false);

  state.toggleDevice("climate");
  state.setTarget(22.3);
  state = useHome.getState();
  assert.equal(state.climate.on, false);
  assert.equal(state.climate.target, 22.5);

  const previousNonce = state.view.nonce;
  state.focusRoom("living");
  assert.equal(useHome.getState().view.room, "living");
  assert.equal(useHome.getState().view.nonce, previousNonce + 1);

  const energy = getEnergySummary(useHome.getState(), new Date(2026, 0, 1, 18));
  assert.equal(energy.hours.length, 24);
  assert.equal(energy.categories.length, 4);
  assert.equal(energy.currentHour, 18);
  assert.ok(energy.todayKwh > 0);

  const initialFan = deviceIsOn(useHome.getState(), "ventilation");
  state.toggleDevice("ventilation");
  state = useHome.getState();
  assert.equal(deviceIsOn(state, "ventilation"), !initialFan);
  assert.equal(state.hardware.snapshot.device.state.actuators.fan, initialFan ? "off" : "on");
  state.commandHardware("fan", initialFan ? "on" : "off");
  state = useHome.getState();
  assert.equal(deviceIsOn(state, "ventilation"), initialFan);
  state.selectSensor("dht");
  assert.equal(useHome.getState().selectedSensor, "dht");
  assert.equal(useHome.getState().tab, "hardware");
});
