import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

import {
  LIGHT_ROOMS,
  VISIBLE_LIGHT_ROOMS,
  getRoomLightStates,
  mergeLightActuators,
} from "../src/lighting.js";
import {
  ASSISTANT_SCENARIOS,
  findAssistantScenario,
  localAssistantResponse,
  parseAssistantCommands,
  scenarioIsDemoOnly,
} from "../src/assistant.js";
import { DEMO_SCENARIOS } from "../src/demo.js";
import { applyDemoCommand, createDemoSnapshot } from "../src/demo.js";
import {
  DISTRIBUTED_SENSORS,
  PLAN_LIGHT_FIXTURES,
  VISIBLE_PLAN_LIGHT_FIXTURES,
  SENSOR_CONTROLLER,
  sensorWorldPosition,
} from "../src/villaLayout.js";

test("the lighting catalog has ten unique, independently addressable zones", () => {
  assert.equal(LIGHT_ROOMS.length, 10);
  assert.equal(new Set(LIGHT_ROOMS.map((room) => room.actuator)).size, 10);
  const states = getRoomLightStates({ led: "on" });
  assert.equal(states.salon, true);
  assert.equal(states.cuisine, false);
  assert.equal(states.piscine, false);
  const legacyFallback = getRoomLightStates({}, true);
  assert.equal(legacyFallback.salon, true);
  assert.equal(legacyFallback.cuisine, false);
  // La piscine reste dans le catalogue MQTT historique, mais pas dans la
  // maquette Haven sans bassin.
  assert.equal(VISIBLE_LIGHT_ROOMS.length, 9);
  assert.equal(VISIBLE_LIGHT_ROOMS.some((room) => room.id === "piscine"), false);
  assert.equal(LIGHT_ROOMS.some((room) => room.actuator === "light_piscine"), true);
});

test("legacy led and optimistic salon updates never overwrite another room", () => {
  const merged = mergeLightActuators(
    { led: "on", light_salon: "on", light_cuisine: "on" },
    { led: false },
  );
  assert.equal(merged.led, "off");
  assert.equal(merged.light_salon, "off");
  assert.equal(merged.light_cuisine, "on");
  const salonOnly = mergeLightActuators(merged, { light_salon: true });
  assert.equal(salonOnly.led, "on");
  assert.equal(salonOnly.light_cuisine, "on");
});

test("frontend parser handles room, plural and multi-room commands", () => {
  for (const room of LIGHT_ROOMS) {
    assert.deepEqual(parseAssistantCommands(`Allume la lumière ${room.phrase}`), [
      { actuator: room.actuator, value: "on" },
    ]);
  }
  assert.deepEqual(parseAssistantCommands("Allume la lumière de la cuisine"), [
    { actuator: "light_cuisine", value: "on" },
  ]);
  assert.deepEqual(parseAssistantCommands("Éteins les lumières du salon et de la piscine"), [
    { actuator: "light_salon", value: "off" },
    { actuator: "light_piscine", value: "off" },
  ]);
  assert.deepEqual(parseAssistantCommands("La cuisine est-elle éclairée ?"), []);
  assert.deepEqual(parseAssistantCommands("Éteins la lumière du jardin"), [
    { actuator: "light_jardin", value: "off" },
  ]);
  assert.deepEqual(parseAssistantCommands("Éteins la lumière de l’entrée"), [
    { actuator: "light_entree", value: "off" },
  ]);
  assert.deepEqual(parseAssistantCommands("Allume la lumière du salon et active la ventilation"), [
    { actuator: "light_salon", value: "on" },
    { actuator: "fan", value: "on" },
  ]);
  assert.deepEqual(parseAssistantCommands("Allume la lumière du salon et éteins la ventilation"), [
    { actuator: "light_salon", value: "on" },
    { actuator: "fan", value: "off" },
  ]);
  assert.deepEqual(parseAssistantCommands("Allume la lumière du salon et active la lumière"), [
    { actuator: "light_salon", value: "on" },
  ]);
});

test("ambiguous compound commands are rejected without partial actions", () => {
  for (const message of [
    "Allume toutes les lumières sauf la cuisine",
    "Éteins toutes les lumières du salon",
    "Allume la lumière du salon et active la porte",
    "Allume la lumière du salon et danse",
    "Active le scénario Confort éteins la lumière",
    "Active le scénario Confort scénario Ventilation",
    "Allume la lumière du salon et la ventilation",
    "Allume la lumière du salon ventilation",
    "Active le scénario Confort et éteins la lumière",
    "Active le scénario Confort et éteins la lumière du salon",
    "Active le scénario Confort et active la ventilation",
  ]) {
    assert.throws(() => parseAssistantCommands(message), /./);
  }
  assert.deepEqual(parseAssistantCommands("Allume la lumière du salon et de la cuisine"), [
    { actuator: "light_salon", value: "on" },
    { actuator: "light_cuisine", value: "on" },
  ]);
});

test("assistant and demo scenario catalogs use the same commands and demo flag", () => {
  for (const scenario of ASSISTANT_SCENARIOS) {
    const demoScenario = findAssistantScenario(scenario.id, DEMO_SCENARIOS);
    assert.ok(demoScenario, `scénario démo manquant : ${scenario.id}`);
    assert.deepEqual(demoScenario.commands, scenario.commands);
    assert.equal(scenarioIsDemoOnly(demoScenario), scenario.demo_only);
  }
  const apiScenario = { id: "alerteAir", demo_only: true, commands: [] };
  assert.equal(scenarioIsDemoOnly(apiScenario), true);
  assert.equal(findAssistantScenario("alerteAir", [apiScenario], DEMO_SCENARIOS), apiScenario);
});

test("local state questions use the selected room and its aliases", () => {
  const response = localAssistantResponse("La cuisine est-elle éclairée ?", {
    device: { state: { actuators: { led: "off", light_cuisine: "on" } } },
    measurements: {},
  });
  assert.match(response.reply, /Cuisine : allumée/);
});

test("demo commands preserve the state of the other rooms", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  const initial = createDemoSnapshot(now);
  const cuisineOn = applyDemoCommand(initial, "light_cuisine", "on", now);
  assert.equal(cuisineOn.simulation.actuators.light_cuisine, "on");
  const salonOff = applyDemoCommand(cuisineOn, "led", "off", now);
  assert.equal(salonOff.simulation.actuators.light_salon, "off");
  assert.equal(salonOff.simulation.actuators.light_cuisine, "on");
});

test("eight sensors are distributed with mounting data and 24 wired connections", () => {
  assert.equal(DISTRIBUTED_SENSORS.length, 8);
  assert.equal(new Set(DISTRIBUTED_SENSORS.map((sensor) => sensor.id)).size, 8);
  assert.deepEqual(
    new Set(DISTRIBUTED_SENSORS.map((sensor) => sensor.roomId)),
    new Set(["chambre", "salon", "entree", "bureau", "cuisine", "jardin", "salleDeBain"]),
  );
  assert.equal(DISTRIBUTED_SENSORS.reduce((total, sensor) => total + sensor.wires.length, 0), 24);
  const positions = DISTRIBUTED_SENSORS.map((sensor) => sensorWorldPosition(sensor));
  assert.equal(new Set(positions.map((position) => `${position.x}:${position.z}`)).size, 8);
  for (const sensor of DISTRIBUTED_SENSORS) {
    assert.ok(sensor.mount.length > 0);
    assert.equal(sensor.route[0].x, sensor.plan.x);
    assert.equal(sensor.route[0].y, sensor.plan.y);
    assert.equal(sensor.route.at(-1).x, SENSOR_CONTROLLER.plan.x);
    assert.equal(sensor.route.at(-1).y, SENSOR_CONTROLLER.plan.y);
    for (const wire of sensor.wires) assert.ok(wire.pin && wire.color);
  }
});

test("the interactive plan exposes visible lamps and retains historical MQTT fixtures", () => {
  assert.equal(PLAN_LIGHT_FIXTURES.length, 10);
  assert.deepEqual(
    new Set(PLAN_LIGHT_FIXTURES.map((fixture) => fixture.roomId)),
    new Set(LIGHT_ROOMS.map((room) => room.id)),
  );
  assert.equal(VISIBLE_PLAN_LIGHT_FIXTURES.length, 9);
  assert.deepEqual(
    new Set(VISIBLE_PLAN_LIGHT_FIXTURES.map((fixture) => fixture.roomId)),
    new Set(VISIBLE_LIGHT_ROOMS.map((room) => room.id)),
  );
  assert.equal(VISIBLE_PLAN_LIGHT_FIXTURES.some((fixture) => fixture.roomId === "piscine"), false);
});

test("the SVG plan renders every distributed sensor, cable and the controller", async (t) => {
  const server = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { default: FloorPlan } = await server.ssrLoadModule("/src/FloorPlan.jsx");
  const html = renderToStaticMarkup(React.createElement(FloorPlan, {
    deviceState: { actuators: {} },
    allowedActuators: new Set(),
  }));

  assert.equal((html.match(/class="plan-sensor-wire"/g) || []).length, 24);
  assert.equal((html.match(/data-sensor-module=/g) || []).length, 8);
  assert.equal((html.match(/class="plan-lamp-fixture/g) || []).length, 9);
  assert.doesNotMatch(html, /plan-pool|Afficher la piscine|>PISCINE</);
  assert.match(html, /data-sensor-count="8"/);
  assert.match(html, /data-wire-count="24"/);
  assert.match(html, /class="plan-sensor-controller"/);
  assert.match(html, /8 CAPTEURS · 24 FILS/);
  for (const sensor of DISTRIBUTED_SENSORS) {
    assert.match(html, new RegExp(`data-sensor-module="${sensor.id}"`));
    for (const wire of sensor.wires) {
      assert.match(html, new RegExp(`data-pin="${wire.pin}"`));
    }
  }
});
