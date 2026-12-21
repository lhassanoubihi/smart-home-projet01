import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

test("Haven links all 13 devices and 8 sensors to its own ESP32 catalog", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const network = await server.ssrLoadModule("/src/havenNetwork.ts");
  const { useHome, DEVICES } = await server.ssrLoadModule("/src/store.ts");
  const { applyHavenDeviceCommand } = await server.ssrLoadModule("/src/havenControl.ts");

  assert.equal(network.HAVEN_DEVICE_LINKS.length, 13);
  assert.equal(network.HAVEN_SENSOR_LINKS.length, 8);
  assert.equal(network.HAVEN_SENSOR_WIRE_COUNT, 24);
  assert.equal(network.HAVEN_DEVICE_LINK_COUNT, 13);
  assert.equal(network.HAVEN_TOTAL_WIRE_COUNT, 37);
  assert.equal(DEVICES.length, 13);
  assert.deepEqual(new Set(DEVICES.map((device) => device.id)), new Set(network.HAVEN_DEVICE_IDS));
  assert.equal(Object.keys(useHome.getState().hardware.havenActuators).length, 13);
  for (const link of network.HAVEN_DEVICE_LINKS) {
    assert.ok(link.values.includes(useHome.getState().hardware.havenActuators[link.actuator]), link.id);
  }

  for (const link of network.HAVEN_DEVICE_LINKS) {
    const value = link.values[0];
    const next = applyHavenDeviceCommand(useHome.getState().hardware, link.id, value);
    assert.equal(next.havenActuators[link.actuator], value, link.id);
  }

  useHome.getState().toggleDevice("pool");
  assert.equal(useHome.getState().hardware.havenActuators.light_pool, "off");
  useHome.getState().toggleDevice("pool");
  assert.equal(useHome.getState().hardware.havenActuators.light_pool, "on");

  useHome.getState().applyScene("away");
  const sceneState = useHome.getState();
  for (const link of network.HAVEN_DEVICE_LINKS) {
    assert.ok(link.actuator in sceneState.hardware.havenActuators, link.actuator);
  }
});
