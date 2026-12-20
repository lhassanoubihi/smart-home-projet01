import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

import {
  ESP32_SENSORS,
  formatEsp32Measurement,
  getEsp32SensorMarkerPosition,
  getEsp32SensorState,
} from "../src/esp32Sensors.js";
import { createDemoSnapshot } from "../src/demo.js";
import { sensorWorldPosition } from "../src/villaLayout.js";

const snapshot = createDemoSnapshot(new Date("2026-12-19T12:00:00Z"));

test("the ESP32 catalog keeps all eight physical modules and places MQ-2 in the kitchen", () => {
  assert.equal(ESP32_SENSORS.length, 8);
  assert.deepEqual(
    new Set(ESP32_SENSORS.map((sensor) => sensor.roomId)),
    new Set(["chambre", "salon", "entree", "bureau", "cuisine", "jardin", "salleDeBain"]),
  );
  const gas = ESP32_SENSORS.find((sensor) => sensor.id === "mq2");
  assert.equal(gas.roomId, "cuisine");
  assert.equal(gas.roomLabel, "Cuisine");
  assert.equal(gas.label, "MQ-2");
  assert.deepEqual(gas.measurementKeys, ["gas"]);
  assert.match(gas.meaning, /cuisine/i);
  const marker = getEsp32SensorMarkerPosition(gas);
  const physical = sensorWorldPosition(gas);
  assert.equal(marker.x, physical.x);
  assert.equal(marker.z, physical.z);
  assert.equal(marker.y, physical.y + 0.34);
});

test("sensor state distinguishes valid zero readings from missing or offline data", () => {
  const contact = ESP32_SENSORS.find((sensor) => sensor.id === "contact");
  const closed = getEsp32SensorState(contact, {
    door_open: { value: 0, unit: "bool" },
  }, { online: true });
  assert.equal(closed.active, true);
  assert.equal(closed.status, "Actif");
  assert.equal(closed.value, "Fermée");

  const missing = getEsp32SensorState(contact, {}, { online: true });
  assert.equal(missing.active, false);
  assert.equal(missing.status, "Inactif");
  assert.equal(missing.value, "—");

  const offline = getEsp32SensorState(contact, {
    door_open: { value: 1, unit: "bool" },
  }, { online: false });
  assert.equal(offline.active, false);
  assert.equal(offline.reason, "Contrôleur hors ligne");
  assert.equal(formatEsp32Measurement("gas", { value: 0, unit: "" }), "0 /100");
  assert.equal(formatEsp32Measurement("gas", { value: 16, unit: "indice 0-100" }), "16 /100");
});

test("the sensor catalog SSR contains every module, meaning and visibility control", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: Esp32SensorCatalog } = await server.ssrLoadModule("/src/Esp32SensorCatalog.jsx");
  const html = renderToStaticMarkup(React.createElement(Esp32SensorCatalog, {
    measurements: snapshot.measurements,
    connected: true,
    demo: true,
    selectedId: "mq2",
    markersVisible: true,
  }));
  assert.equal((html.match(/data-esp32-sensor=/g) || []).length, 8);
  for (const sensor of ESP32_SENSORS) {
    assert.match(html, new RegExp(`data-esp32-sensor="${sensor.id}"`));
    assert.match(html, new RegExp(sensor.meaning.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(html, /Cuisine/);
  assert.match(html, /Gaz · MQ-2/);
  assert.match(html, /Masquer les repères des capteurs/);
  assert.match(html, /Humidité du sol/);
  assert.match(html, /Particules PM2.5/);
  assert.match(html, /8 actifs sur 8/);
});

test("the 2D plan shares sensor selection and visibility", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: FloorPlan } = await server.ssrLoadModule("/src/FloorPlan.jsx");
  const props = {
    deviceState: { actuators: {} },
    allowedActuators: new Set(),
    measurements: snapshot.measurements,
    sensorOnline: true,
    selectedSensorId: "mq2",
    onSelectSensor: () => {},
  };
  const visible = renderToStaticMarkup(React.createElement(FloorPlan, {
    ...props,
    sensorMarkersVisible: true,
  }));
  assert.equal((visible.match(/data-sensor-module=/g) || []).length, 8);
  assert.match(visible, /data-sensor-module="mq2"[^>]*class="plan-sensor-module selected active"/);
  assert.equal((visible.match(/role="button"/g) || []).length >= 8, true);

  const hidden = renderToStaticMarkup(React.createElement(FloorPlan, {
    ...props,
    sensorMarkersVisible: false,
  }));
  assert.doesNotMatch(hidden, /data-sensor-module=/);
  assert.equal((hidden.match(/class="plan-sensor-wire"/g) || []).length, 24);
});

test("the 3D scene exposes eight selectable pins and can hide them", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: HouseScene3D } = await server.ssrLoadModule("/src/HouseScene3D.jsx");
  const props = {
    deviceState: snapshot.device.state,
    measurements: snapshot.measurements,
    allowedActuators: new Set(),
    sensorOnline: true,
    selectedSensorId: "mq2",
  };
  const visible = renderToStaticMarkup(React.createElement(HouseScene3D, {
    ...props,
    sensorMarkersVisible: true,
  }));
  assert.equal((visible.match(/data-sensor-marker=/g) || []).length, 8);
  assert.match(visible, /data-sensor-marker="mq2"/);
  assert.match(visible, /Capteur sélectionné : Gaz · MQ-2/);
  assert.match(visible, /Masquer les repères des capteurs/);

  const hidden = renderToStaticMarkup(React.createElement(HouseScene3D, {
    ...props,
    sensorMarkersVisible: false,
    selectedSensorId: null,
  }));
  assert.doesNotMatch(hidden, /data-sensor-marker=/);
  assert.match(hidden, /Afficher les repères des capteurs/);
});
