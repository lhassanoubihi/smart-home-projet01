import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

import { LIGHT_ROOMS, VISIBLE_LIGHT_ROOMS } from "../src/lighting.js";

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

test("the Haven 3D scene assigns every visible fixture and omits the pool", async (t) => {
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
  t.after(async () => {
    await server.close();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const { createHouseScene } = await server.ssrLoadModule("/src/houseScene.js");
  const house = createHouseScene();
  assert.ok(house.lights.length >= VISIBLE_LIGHT_ROOMS.length);
  assert.deepEqual(
    new Set(house.lights.map((item) => item.roomId)),
    new Set(VISIBLE_LIGHT_ROOMS.map((room) => room.id)),
  );
  assert.equal(house.lights.some((item) => item.roomId === "piscine"), false);
  assert.equal(LIGHT_ROOMS.some((room) => room.id === "piscine"), true);
  const cameraModule = house.scene.getObjectByName("esp32-cam-pir-module-separe");
  assert.ok(cameraModule, "le module caméra doit être visible dans la maquette");
  assert.deepEqual(cameraModule.userData, {
    module: "ESP32-CAM",
    cameraSensor: "OV2640",
    motionSensor: "PIR GPIO13",
    connected: false,
  });
  for (const item of house.lights) {
    assert.ok(item.roomId, "chaque lampe doit avoir une pièce");
    assert.ok(
      LIGHT_ROOMS.some((room) => room.id === item.roomId && room.actuator === item.actuator),
      `lampe non associée : ${item.roomId}/${item.actuator}`,
    );
  }
});
