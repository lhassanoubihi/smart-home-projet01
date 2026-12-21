import { createSolarEstimate } from "./solar.js";
import { createConsumptionProfile } from "./energy.js";
import { LIGHT_ROOMS, roomLightLabel } from "./lighting.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 1) => Number(value.toFixed(digits));
const iso = (date) => date.toISOString();

// Local RFID fixtures mirror simulator/device_sim.py and backend FAKE_CARDS.
// They are demonstration data only; browser commands never call MQTT or the API.
export const DEMO_RFID_CARDS = [
  { uid: "01:02:03:04", role: "resident", active: true },
  { uid: "11:22:33:44", role: "invite", active: true },
  { uid: "55:66:77:88", role: "invite", active: false },
];

const ACTUATOR_LABELS = {
  led: "Éclairage",
  fan: "Ventilation",
  door: "Porte d’entrée",
  buzzer: "Alarme sonore",
  mode: "Mode maison",
  pump: "Arrosage du jardin",
};

const VALUE_LABELS = {
  on: "activé",
  off: "désactivé",
  open: "ouvert",
  closed: "fermé",
  auto: "automatique",
  manual: "manuel",
};

function makeRoomLightStates(salonOn = "on") {
  return Object.fromEntries(LIGHT_ROOMS.map((room) => [
    room.actuator,
    room.id === "salon" ? salonOn : "off",
  ]));
}

function syncRoomLights(internal) {
  LIGHT_ROOMS.forEach((room) => {
    if (room.id === "salon") internal.actuators.light_salon = internal.actuators.led;
    else internal.actuators[room.actuator] ||= "off";
  });
}

function solarLight(date) {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  if (hour < 6 || hour > 19) return 8;
  return 35 + Math.max(0, Math.sin(((hour - 6) / 13) * Math.PI)) * 1850;
}

function indoorLight(date, ledOn) {
  // The sensor represents an interior room, not the outdoor irradiance used
  // by the solar estimator. LED and daylight remain separate contributions.
  const outdoor = Math.max(0, solarLight(date) - 8);
  return (ledOn ? 300 : 12) + Math.min(180, outdoor * 0.18);
}

function makePoint(date, value, unit) {
  return { timestamp: iso(date), value: round(value), unit };
}

function seedHistory(now) {
  const temperature = [];
  const humidity = [];
  const presence = [];
  const light = [];
  const gas = [];
  const distance = [];
  const doorOpen = [];
  const soilMoisture = [];
  const pm25 = [];
  for (let index = 23; index >= 0; index -= 1) {
    const date = new Date(now.getTime() - index * 5 * 60 * 1000);
    const wave = Math.sin((23 - index) * 0.42);
    temperature.push(makePoint(date, 22.7 + wave * 0.65, "°C"));
    humidity.push(makePoint(date, 49 - wave * 2.4, "%"));
    presence.push(makePoint(date, Math.sin((23 - index) * 0.31) > -0.55 ? 1 : 0, "bool"));
    light.push(makePoint(date, indoorLight(date, true), "lux"));
    gas.push(makePoint(date, 16 + Math.sin((23 - index) * 0.17) * 1.8, ""));
    distance.push(makePoint(date, 90 + Math.sin((23 - index) * 0.23) * 13, "cm"));
    doorOpen.push(makePoint(date, 0, "bool"));
    soilMoisture.push(makePoint(date, 42 + Math.sin((23 - index) * 0.21) * 3, "%"));
    pm25.push(makePoint(date, 8 + Math.sin((23 - index) * 0.19) * 1.5, "µg/m³"));
  }
  return { temperature, humidity, presence, light, gas, distance, door_open: doorOpen, soil_moisture: soilMoisture, pm25 };
}

function seedEvents(now) {
  return [
    {
      id: "demo-1",
      type: "presence",
      detail: "Mouvement détecté dans le salon",
      timestamp: iso(new Date(now.getTime() - 45 * 1000)),
    },
    {
      id: "demo-2",
      type: "commande",
      detail: "Éclairage activé depuis le tableau de bord",
      timestamp: iso(new Date(now.getTime() - 4 * 60 * 1000)),
    },
    {
      id: "demo-3",
      type: "online",
      detail: "ESP32 · Villa Les Oliviers connectée",
      timestamp: iso(new Date(now.getTime() - 18 * 60 * 1000)),
    },
  ];
}

function createInternalState(now) {
  const actuators = { led: "on", fan: "off", door: "closed", buzzer: "off", pump: "off", ...makeRoomLightStates("on") };
  const temperature = 23.4;
  return {
    version: 1,
    tick: 0,
    lastUpdate: now.getTime(),
    mode: "manual",
    actuators,
    temperature,
    humidity: 47,
    light: indoorLight(now, true),
    presence: 1,
    gas: 16,
    gasAlert: false,
    soilMoisture: 42,
    pm25: 8,
    distance: 82,
    lastMotion: now.getTime() - 8000,
    history: seedHistory(now),
    events: seedEvents(now),
  };
}

function addEvent(internal, type, detail, now, id) {
  internal.events = [
    { id: id || `demo-${now.getTime()}-${internal.tick}`, type, detail, timestamp: iso(now) },
    ...internal.events,
  ].slice(0, 10);
}

function appendHistory(internal, now) {
  const readings = {
    temperature: [internal.temperature, "°C"],
    humidity: [internal.humidity, "%"],
    presence: [internal.presence, "bool"],
    light: [internal.light, "lux"],
    gas: [internal.gas, ""],
    distance: [internal.distance, "cm"],
    door_open: [internal.actuators.door === "open" ? 1 : 0, "bool"],
    soil_moisture: [internal.soilMoisture, "%"],
    pm25: [internal.pm25, "µg/m³"],
  };
  Object.entries(readings).forEach(([key, [value, unit]]) => {
    if (!Array.isArray(internal.history[key])) internal.history[key] = [];
    internal.history[key].push(makePoint(now, value, unit));
    internal.history[key] = internal.history[key].slice(-32);
  });
}

function materialize(internal, now) {
  const timestamp = iso(now);
  const reading = (value, unit) => ({ value, unit, timestamp });
  return {
    device: {
      id: "esp32-demo",
      name: "Villa Les Oliviers",
      online: true,
      last_seen: timestamp,
      state: { mode: internal.mode, actuators: { ...internal.actuators } },
    },
    measurements: {
      temperature: reading(round(internal.temperature), "°C"),
      humidity: reading(round(internal.humidity, 0), "%"),
      light: reading(Math.round(internal.light), "lux"),
      presence: reading(internal.presence, "bool"),
      gas: reading(round(internal.gas, 0), ""),
      distance: reading(round(internal.distance, 0), "cm"),
      door_open: reading(internal.actuators.door === "open" ? 1 : 0, "bool"),
      soil_moisture: reading(round(internal.soilMoisture), "%"),
      pm25: reading(round(internal.pm25), "µg/m³"),
    },
    history: internal.history,
    // Seule la démo locale expose une estimation solaire. Le mode API reste
    // volontairement vide tant qu'aucun compteur ne fournit de mesure.
    energy: createSolarEstimate(now),
    // Consumption is a separate local simulation, never a meter reading.
    consumption: createConsumptionProfile(now),
    events: internal.events,
    simulation: internal,
  };
}

export function createDemoSnapshot(now = new Date()) {
  return materialize(createInternalState(now), now);
}

export function advanceDemoSnapshot(previous, now = new Date()) {
  if (!previous?.simulation) return createDemoSnapshot(now);
  const internal = {
    ...previous.simulation,
    actuators: { ...previous.simulation.actuators },
    history: Object.fromEntries(
      Object.entries(previous.simulation.history).map(([key, points]) => [key, [...points]]),
    ),
    events: [...previous.simulation.events],
  };
  internal.soilMoisture = Number.isFinite(internal.soilMoisture) ? internal.soilMoisture : 42;
  internal.pm25 = Number.isFinite(internal.pm25) ? internal.pm25 : 8;
  internal.actuators.pump ||= "off";
  syncRoomLights(internal);
  const elapsed = clamp((now.getTime() - internal.lastUpdate) / 1000, 0, 90);
  internal.tick += 1;
  internal.lastUpdate = now.getTime();

  const previousPresence = internal.presence;
  const presenceWave = Math.sin(internal.tick * 0.19) + Math.sin(internal.tick * 0.071) * 0.45;
  internal.presence = presenceWave > -0.62 ? 1 : 0;
  if (internal.presence !== previousPresence) {
    addEvent(
      internal,
      "presence",
      internal.presence ? "Mouvement détecté dans le salon" : "Maison momentanément inoccupée",
      now,
    );
  }
  if (internal.presence) internal.lastMotion = now.getTime();

  if (internal.mode === "auto") {
    const recentPresence = now.getTime() - internal.lastMotion < 30000;
    internal.actuators.led = recentPresence && internal.light < 100 ? "on" : "off";
    internal.actuators.light_salon = internal.actuators.led;
    if (internal.temperature >= 28 || internal.gas >= 60) internal.actuators.fan = "on";
    if (internal.temperature <= 26 && internal.gas < 50) internal.actuators.fan = "off";
  }
  if (internal.gas >= 60) internal.actuators.fan = "on";

  const hour = now.getHours() + now.getMinutes() / 60;
  const thermalTarget = 22.5
    + internal.presence * 0.45
    + (internal.actuators.led === "on" ? 0.1 : 0)
    - (internal.actuators.fan === "on" ? 0.85 : 0)
    + Math.sin(((hour - 9) / 24) * Math.PI * 2) * 0.45;
  const thermalResponse = 1 - Math.exp(-Math.max(elapsed, 1) / 42);
  internal.temperature += (thermalTarget - internal.temperature) * thermalResponse;
  internal.temperature += Math.sin(internal.tick * 1.73) * 0.018;

  const humidityTarget = 51 - (internal.temperature - 22) * 2.1 + Math.sin(internal.tick * 0.13) * 0.5;
  internal.humidity += (humidityTarget - internal.humidity) * (1 - Math.exp(-Math.max(elapsed, 1) / 65));

  const lightTarget = indoorLight(now, internal.actuators.led === "on");
  internal.light += (lightTarget - internal.light) * (1 - Math.exp(-Math.max(elapsed, 1) / 18));
  internal.light += Math.sin(internal.tick * 2.1) * 4;
  const gasTarget = internal.gasAlert ? 85 : 16;
  internal.gas = gasTarget + Math.sin(internal.tick * 0.17) * (internal.gasAlert ? 2 : 1.8);
  internal.distance = (internal.presence ? 82 : 138) + Math.sin(internal.tick * 0.23) * 13;
  const moistureTarget = internal.actuators.pump === "on" ? 68 : 38 + Math.sin(internal.tick * 0.08) * 5;
  internal.soilMoisture += (moistureTarget - internal.soilMoisture) * (1 - Math.exp(-Math.max(elapsed, 1) / 55));
  internal.pm25 = Math.max(2, 8 + Math.sin(internal.tick * 0.16) * 2 + (internal.gasAlert ? 18 : 0));

  appendHistory(internal, now);
  return materialize(internal, now);
}

export function applyDemoCommand(previous, actuator, value, now = new Date()) {
  const current = previous?.simulation ? previous : createDemoSnapshot(now);
  const internal = {
    ...current.simulation,
    actuators: { ...current.simulation.actuators },
    history: Object.fromEntries(
      Object.entries(current.simulation.history).map(([key, points]) => [key, [...points]]),
    ),
    events: [...current.simulation.events],
  };
  internal.tick += 1;
  internal.lastUpdate = now.getTime();
  internal.soilMoisture = Number.isFinite(internal.soilMoisture) ? internal.soilMoisture : 42;
  internal.pm25 = Number.isFinite(internal.pm25) ? internal.pm25 : 8;
  internal.actuators.pump ||= "off";
  syncRoomLights(internal);

  if (internal.gas >= 60 && actuator === "fan" && value === "off") {
    const reason = "Ventilation bloquée : règle locale d’alerte air prioritaire";
    addEvent(internal, "commande:refus", reason, now);
    const result = materialize(internal, now);
    result.commandStatus = "rejected";
    result.commandReason = reason;
    return result;
  }

  const roomLight = LIGHT_ROOMS.find((room) => room.actuator === actuator);
  if (actuator === "mode") {
    internal.mode = value;
    if (value === "auto") internal.actuators.buzzer = "off";
  } else if (roomLight) {
    internal.actuators[actuator] = value;
    if (roomLight.id === "salon") internal.actuators.led = value;
    internal.mode = "manual";
  } else {
    internal.actuators[actuator] = value;
    if (actuator === "led") internal.actuators.light_salon = value;
    if (["led", "fan", "buzzer"].includes(actuator)) internal.mode = "manual";
  }
  syncRoomLights(internal);

  const label = roomLight ? roomLightLabel(actuator) : ACTUATOR_LABELS[actuator] || actuator;
  const stateLabel = VALUE_LABELS[value] || value;
  addEvent(internal, actuator === "door" ? "door" : "commande", `${label} ${stateLabel} depuis le tableau de bord`, now);
  const result = materialize(internal, now);
  result.commandStatus = "done";
  return result;
}

export function applyDemoBadge(previous, uid, now = new Date()) {
  const current = previous?.simulation ? previous : createDemoSnapshot(now);
  const normalized = String(uid || "").trim().toUpperCase();
  const card = DEMO_RFID_CARDS.find((item) => item.uid.toUpperCase() === normalized);
  const rfid = {
    uid: normalized || "—",
    role: card?.role || "unknown",
    granted: Boolean(card?.active),
  };
  // An authorized badge opens the door for this local demonstration. A
  // revoked or unknown badge never changes the actuator state.
  const snapshot = rfid.granted
    ? applyDemoCommand(current, "door", "open", now)
    : current;
  return { snapshot, rfid };
}

export function applyDemoScenario(previous, scenario, now = new Date()) {
  const resetAlert = previous?.simulation && scenario.id !== "alerteAir" && previous.simulation.gas >= 60;
  const base = resetAlert
    ? materialize({
        ...previous.simulation,
        gas: 16,
        gasAlert: false,
        actuators: { ...previous.simulation.actuators, buzzer: "off" },
      }, now)
    : previous;
  let refusedDuringScenario = false;
  const result = scenario.commands.reduce((snapshot, command) => {
    if (refusedDuringScenario) return snapshot;
    const next = applyDemoCommand(snapshot, command.actuator, command.value, now);
    if (next.commandStatus === "rejected") refusedDuringScenario = true;
    return next;
  }, base);
  if (scenario.id !== "alerteAir" || !result?.simulation) return result;
  const internal = {
    ...result.simulation,
    gas: 85,
    gasAlert: true,
    actuators: { ...result.simulation.actuators, fan: "on" },
    events: [
      {
        id: `demo-gas-${now.getTime()}`,
        type: "alerte:gas",
        detail: "Indice de gaz simulé · maquette basse tension",
        timestamp: iso(now),
      },
      ...result.simulation.events,
    ],
  };
  const alertResult = materialize(internal, now);
  alertResult.commandStatus = result.commandStatus || "done";
  if (result.commandReason) alertResult.commandReason = result.commandReason;
  return alertResult;
}

export function makeDemoPrediction(modelId, snapshot) {
  const presence = snapshot?.measurements?.presence?.value === 1;
  const modelBias = {
    logistic_regression: -0.09,
    random_forest: 0.015,
    extra_trees: -0.005,
    gradient_boosting: 0.025,
  };
  const tick = snapshot?.simulation?.tick || 0;
  const probability = clamp(
    (presence ? 0.84 : 0.12) + (modelBias[modelId] || 0) + Math.sin(tick * 0.31) * 0.025,
    0.05,
    0.96,
  );
  return {
    available: true,
    probability,
    label: probability >= 0.5 ? 1 : 0,
    horizon_min: 15,
    model_version: `${modelId} · démo`,
    simulated: true,
    suggestion: probability < 0.2 ? "Activer le mode veille" : "Garder le mode confort",
  };
}

export const DEMO_SCENARIOS = [
  {
    id: "confort",
    label: "Confort",
    description: "Lumière douce et température stable",
    commands: [
      { actuator: "mode", value: "manual" },
      { actuator: "led", value: "on" },
      { actuator: "fan", value: "off" },
    ],
  },
  {
    id: "ventilation",
    label: "Ventilation",
    description: "Renouveler l’air du logement",
    commands: [
      { actuator: "mode", value: "manual" },
      { actuator: "fan", value: "on" },
    ],
  },
  {
    id: "absence",
    label: "Absence",
    description: "Éteindre et revenir au mode auto",
    commands: [
      { actuator: "led", value: "off" },
      { actuator: "fan", value: "off" },
      { actuator: "mode", value: "auto" },
    ],
  },
  {
    id: "alerteAir",
    label: "Alerte air",
    description: "Simulation locale d’une anomalie de gaz, sans MQTT",
    demoOnly: true,
    commands: [
      { actuator: "fan", value: "on" },
      { actuator: "buzzer", value: "on" },
    ],
  },
];

export const DEMO_PREVIEW_STATE = {
  mode: "manual",
  actuators: { led: "on", fan: "off", door: "closed", buzzer: "off", ...makeRoomLightStates("on") },
};
