const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (value, digits = 1) => Number(value.toFixed(digits));
const iso = (date) => date.toISOString();

const ACTUATOR_LABELS = {
  led: "Éclairage",
  fan: "Ventilation",
  door: "Porte d’entrée",
  buzzer: "Alarme sonore",
  mode: "Mode maison",
};

const VALUE_LABELS = {
  on: "activé",
  off: "désactivé",
  open: "ouvert",
  auto: "automatique",
  manual: "manuel",
};

function solarLight(date) {
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  if (hour < 6 || hour > 19) return 8;
  return 35 + Math.max(0, Math.sin(((hour - 6) / 13) * Math.PI)) * 1850;
}

function makePoint(date, value, unit) {
  return { timestamp: iso(date), value: round(value), unit };
}

function seedHistory(now) {
  const temperature = [];
  const humidity = [];
  const presence = [];
  const power = [];
  for (let index = 23; index >= 0; index -= 1) {
    const date = new Date(now.getTime() - index * 5 * 60 * 1000);
    const wave = Math.sin((23 - index) * 0.42);
    temperature.push(makePoint(date, 22.7 + wave * 0.65, "°C"));
    humidity.push(makePoint(date, 49 - wave * 2.4, "%"));
    presence.push(makePoint(date, Math.sin((23 - index) * 0.31) > -0.55 ? 1 : 0, "bool"));
    power.push(makePoint(date, 0.11 + (index % 5 === 0 ? 0.07 : 0) + wave * 0.012, "kW"));
  }
  return { temperature, humidity, presence, power };
}

function weekLabels(now) {
  const formatter = new Intl.DateTimeFormat("fr-FR", { weekday: "short" });
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() - (6 - index));
    return formatter.format(date).replace(".", "");
  });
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
  const actuators = { led: "on", fan: "off", door: "closed", buzzer: "off" };
  const temperature = 23.4;
  return {
    version: 1,
    tick: 0,
    lastUpdate: now.getTime(),
    mode: "manual",
    actuators,
    temperature,
    humidity: 47,
    light: solarLight(now) + 145,
    presence: 1,
    gas: 16,
    distance: 82,
    lastMotion: now.getTime() - 8000,
    doorOpenedAt: 0,
    energyToday: 8.36,
    history: seedHistory(now),
    events: seedEvents(now),
    weekLabels: weekLabels(now),
  };
}

function powerFor(actuators) {
  return 0.055
    + (actuators.led === "on" ? 0.115 : 0)
    + (actuators.fan === "on" ? 0.048 : 0)
    + (actuators.buzzer === "on" ? 0.006 : 0);
}

function addEvent(internal, type, detail, now, id) {
  internal.events = [
    { id: id || `demo-${now.getTime()}-${internal.tick}`, type, detail, timestamp: iso(now) },
    ...internal.events,
  ].slice(0, 10);
}

function appendHistory(internal, now) {
  internal.history.temperature.push(makePoint(now, internal.temperature, "°C"));
  internal.history.humidity.push(makePoint(now, internal.humidity, "%"));
  internal.history.presence.push(makePoint(now, internal.presence, "bool"));
  internal.history.power.push(makePoint(now, powerFor(internal.actuators), "kW"));
  Object.keys(internal.history).forEach((key) => {
    internal.history[key] = internal.history[key].slice(-32);
  });
}

function materialize(internal, now) {
  const timestamp = iso(now);
  const reading = (value, unit) => ({ value, unit, timestamp });
  const power = powerFor(internal.actuators);
  const weeklyValues = [6.2, 7.1, 5.8, 8.4, 7.7, 9.2, internal.energyToday];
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
    },
    history: internal.history,
    energy: {
      available: true,
      simulated: true,
      currentPower: round(power, 3),
      today: round(internal.energyToday, 2),
      weekly: internal.weekLabels.map((label, index) => ({
        label,
        value: index === 6 ? round(internal.energyToday, 2) : weeklyValues[index],
      })),
    },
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
    weekLabels: [...previous.simulation.weekLabels],
  };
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
    if (internal.temperature >= 28) internal.actuators.fan = "on";
    if (internal.temperature <= 26) internal.actuators.fan = "off";
  }

  if (internal.actuators.door === "open" && internal.doorOpenedAt && now.getTime() - internal.doorOpenedAt > 6000) {
    internal.actuators.door = "closed";
    internal.doorOpenedAt = 0;
    addEvent(internal, "door", "Porte refermée automatiquement après l’ouverture", now);
  }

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

  const lightTarget = solarLight(now) + (internal.actuators.led === "on" ? 145 : 0);
  internal.light += (lightTarget - internal.light) * (1 - Math.exp(-Math.max(elapsed, 1) / 18));
  internal.light += Math.sin(internal.tick * 2.1) * 4;
  internal.gas = 16 + Math.sin(internal.tick * 0.17) * 1.8;
  internal.distance = (internal.presence ? 82 : 138) + Math.sin(internal.tick * 0.23) * 13;

  internal.energyToday += powerFor(internal.actuators) * (elapsed / 3600);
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
    weekLabels: [...current.simulation.weekLabels],
  };
  internal.tick += 1;
  internal.lastUpdate = now.getTime();

  if (actuator === "mode") {
    internal.mode = value;
    if (value === "auto") internal.actuators.buzzer = "off";
  } else {
    internal.actuators[actuator] = value;
    if (["led", "fan", "buzzer"].includes(actuator)) internal.mode = "manual";
    if (actuator === "door" && value === "open") internal.doorOpenedAt = now.getTime();
  }

  const label = ACTUATOR_LABELS[actuator] || actuator;
  const stateLabel = VALUE_LABELS[value] || value;
  addEvent(internal, actuator === "door" ? "door" : "commande", `${label} ${stateLabel} depuis le tableau de bord`, now);
  return materialize(internal, now);
}

export function applyDemoScenario(previous, scenario, now = new Date()) {
  return scenario.commands.reduce(
    (snapshot, command) => applyDemoCommand(snapshot, command.actuator, command.value, now),
    previous,
  );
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
];

export const DEMO_PREVIEW_STATE = {
  mode: "manual",
  actuators: { led: "on", fan: "off", door: "closed", buzzer: "off" },
};
