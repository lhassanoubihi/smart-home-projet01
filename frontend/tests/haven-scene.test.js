import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { createHavenInitialState, havenReducer } from "../src/havenStore.js";

function canvasContext() {
  return new Proxy({
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
    measureText: () => ({ width: 100 }),
  }, {
    get: (target, key) => target[key] || (() => {}),
    set: (target, key, value) => { target[key] = value; return true; },
  });
}

test("Haven world builds and animates the pool, gate, camera and irrigation", async (t) => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: () => ({ width: 0, height: 0, getContext: canvasContext }),
  };
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  let world;
  t.after(async () => {
    if (world) {
      const { disposeHavenWorld } = await server.ssrLoadModule("/src/havenScene.js");
      disposeHavenWorld(world);
    }
    await server.close();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const { createHavenWorld, updateHavenWorld, HAVEN_HOTSPOTS } = await server.ssrLoadModule("/src/havenScene.js");
  world = createHavenWorld();
  assert.equal(Object.keys(world.lights).length, 6);
  assert.equal(world.sprinklers.length, 2);
  assert.ok(world.water);
  assert.ok(world.gateLeft && world.gateRight);
  assert.ok(world.cameraHead);
  assert.equal(Object.keys(HAVEN_HOTSPOTS).length, 22);
  const { HAVEN_DEVICE_LINKS, HAVEN_TOTAL_WIRE_COUNT } = await server.ssrLoadModule("/src/havenNetwork.ts");
  assert.equal(world.sensorModules.length, 8);
  assert.equal(world.sensorCables.length, 24);
  assert.equal(world.sensorWireCount, 24);
  assert.ok(world.esp32Controller);
  assert.equal(world.esp32Controller.userData.wireCount, 24);
  assert.equal(world.deviceCables.length, 13);
  assert.equal(world.deviceWireCount, 13);
  assert.equal(world.esp32Controller.userData.deviceWireCount, 13);
  assert.equal(world.esp32Controller.userData.totalWireCount, HAVEN_TOTAL_WIRE_COUNT);
  assert.deepEqual(new Set(world.deviceCables.map((cable) => cable.userData.deviceId)), new Set(HAVEN_DEVICE_LINKS.map((link) => link.id)));
  world.deviceCables.forEach((cable, index) => {
    const link = HAVEN_DEVICE_LINKS[index];
    const curves = cable.geometry.parameters.path.curves;
    const end = curves[curves.length - 1].v2;
    assert.equal(cable.userData.deviceId, link.id);
    assert.equal(cable.userData.actuator, link.actuator);
    assert.equal(cable.userData.pin, link.pin);
    assert.ok(curves.length >= 4);
    assert.ok([end.x, end.y, end.z].every(Number.isFinite));
    assert.ok(end.distanceTo(world.esp32Controller.position) < 0.8, `${link.id} cable must terminate at the ESP32`);
  });
  assert.deepEqual(new Set(world.sensorCables.map((cable) => cable.userData.sensorId)), new Set(["dht", "ldr", "pir", "sr04", "mq2", "soil", "pm25", "contact"]));
  assert.ok(world.ventilationRotor);
  assert.ok(HAVEN_HOTSPOTS.ventilation);
  assert.ok(HAVEN_HOTSPOTS.dht && HAVEN_HOTSPOTS.contact);
  assert.deepEqual(HAVEN_HOTSPOTS["esp32-controller"], [1.65, 3.08, -2.98]);
  const contactShadow = world.scene.children.find((child) => child.material?.isShadowMaterial);
  assert.equal(contactShadow?.material.opacity, 0.24);

  let state = createHavenInitialState();
  updateHavenWorld(world, state, 1, 0.016);
  assert.ok(world.water.geometry.attributes.position.count > 0);
  state = havenReducer(state, { type: "setGateLocked", locked: false });
  state = havenReducer(state, { type: "toggleDevice", id: "camera" });
  state = havenReducer(state, { type: "toggleDevice", id: "irrigation" });
  updateHavenWorld(world, state, 2, 0.016);
  assert.equal(world.irrigation.visible, true);
  assert.ok(world.sprinklers[0].geometry.attributes.position.count === 72);
  assert.equal(world.cameraLed.color.getHexString(), "ff7a62");

  const { createInitialHardwareState, applyHardwareCommand } = await server.ssrLoadModule("/src/hardware.ts");
  const fanOnHardware = applyHardwareCommand(createInitialHardwareState(), "fan", "on");
  const fanState = { ...state, hardware: fanOnHardware };
  const initialRotation = world.ventilationRotor.rotation.y;
  updateHavenWorld(world, fanState, 3, 0.5);
  const runningRotation = world.ventilationRotor.rotation.y;
  assert.ok(runningRotation > initialRotation);
  const fanOffHardware = applyHardwareCommand(fanOnHardware, "fan", "off");
  updateHavenWorld(world, { ...fanState, hardware: fanOffHardware }, 4, 0.5);
  assert.equal(world.ventilationRotor.rotation.y, runningRotation);
});
