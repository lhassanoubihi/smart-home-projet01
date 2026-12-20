import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

import { LIGHT_ROOMS } from "../src/lighting.js";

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

test("the 3D scene assigns every fixture to a valid lighting zone", async (t) => {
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
  assert.ok(house.lights.length >= LIGHT_ROOMS.length);
  assert.deepEqual(
    new Set(house.lights.map((item) => item.roomId)),
    new Set(LIGHT_ROOMS.map((room) => room.id)),
  );
  for (const item of house.lights) {
    assert.ok(item.roomId, "chaque lampe doit avoir une pièce");
    assert.ok(
      LIGHT_ROOMS.some((room) => room.id === item.roomId && room.actuator === item.actuator),
      `lampe non associée : ${item.roomId}/${item.actuator}`,
    );
  }
});
