export const HAVEN_LIGHT_ZONES = ["living", "kitchen", "dining", "bedroom", "garden", "pool"];

export const HAVEN_ROOMS = [
  { id: "living", label: "Living room", deviceIds: ["living", "climate"] },
  { id: "kitchen", label: "Kitchen", deviceIds: ["kitchen", "speaker"] },
  { id: "dining", label: "Dining room", deviceIds: ["dining"] },
  { id: "bedroom", label: "Bedroom", deviceIds: ["bedroom", "shades"] },
  { id: "garden", label: "Garden & pool", deviceIds: ["garden", "pool", "irrigation", "gate", "camera"] },
];

export const HAVEN_DEVICES = [
  { id: "living", name: "Floor lamp", kind: "light", room: "living" },
  { id: "climate", name: "Climate", kind: "climate", room: "living" },
  { id: "kitchen", name: "Island pendants", kind: "light", room: "kitchen" },
  { id: "speaker", name: "Kitchen speaker", kind: "speaker", room: "kitchen" },
  { id: "dining", name: "Dining globe", kind: "light", room: "dining" },
  { id: "bedroom", name: "Bedside lamps", kind: "light", room: "bedroom" },
  { id: "shades", name: "Bedroom shade", kind: "shades", room: "bedroom" },
  { id: "garden", name: "Garden lights", kind: "light", room: "garden" },
  { id: "pool", name: "Pool light", kind: "light", room: "garden" },
  { id: "irrigation", name: "Lawn irrigation", kind: "irrigation", room: "garden" },
  { id: "gate", name: "Front gate", kind: "lock", room: "garden" },
  { id: "camera", name: "Garden camera", kind: "camera", room: "garden" },
];

export const HAVEN_TRACKS = [
  { title: "Small Hours", artist: "Marlow", duration: "3:42" },
  { title: "Golden Hour", artist: "Aster Vale", duration: "4:08" },
  { title: "Slow Tide", artist: "Marlow", duration: "3:21" },
];

export const HAVEN_LIGHT_WATTS = {
  living: 32,
  kitchen: 40,
  dining: 26,
  bedroom: 22,
  garden: 30,
  pool: 36,
};

export const HAVEN_SCENES = [
  {
    id: "morning",
    name: "Morning",
    note: "A soft start. The house wakes gently.",
    time: "day",
    lights: { living: 0.35, kitchen: 0.7, dining: 0.55, bedroom: 0, garden: 0, pool: 0 },
    brightness: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    climate: { on: true, target: 22 },
    shades: 1,
    gateLocked: true,
    cameraArmed: false,
    speaker: { playing: true, volume: 0.4, track: 0 },
    irrigation: { on: true, minutes: 4 },
  },
  {
    id: "evening",
    name: "Evening",
    note: "Lamps low, the garden still awake.",
    time: "dusk",
    lights: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    brightness: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    climate: { on: true, target: 22 },
    shades: 0.65,
    gateLocked: true,
    cameraArmed: false,
    speaker: { playing: true, volume: 0.45, track: 1 },
    irrigation: { on: false, minutes: 5 },
  },
  {
    id: "cinema",
    name: "Cinema",
    note: "The lights go down. The story begins.",
    time: "night",
    lights: { living: 0.22, kitchen: 0, dining: 0.3, bedroom: 0, garden: 0.35, pool: 0.8 },
    brightness: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    climate: { on: true, target: 22 },
    shades: 0,
    gateLocked: true,
    cameraArmed: false,
    speaker: { playing: true, volume: 0.6, track: 2 },
    irrigation: { on: false, minutes: 5 },
  },
  {
    id: "away",
    name: "Away",
    note: "A quiet house, carefully watched.",
    time: "day",
    lights: { living: 0, kitchen: 0, dining: 0, bedroom: 0, garden: 0, pool: 0 },
    brightness: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    climate: { on: true, target: 26 },
    shades: 0.2,
    gateLocked: true,
    cameraArmed: true,
    speaker: { playing: false, volume: 0.35, track: 0 },
    irrigation: { on: false, minutes: 5 },
  },
  {
    id: "sleep",
    name: "Sleep",
    note: "Nothing to do. Everything is calm.",
    time: "night",
    lights: { living: 0, kitchen: 0, dining: 0, bedroom: 0.18, garden: 0.35, pool: 0.5 },
    brightness: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 },
    climate: { on: true, target: 19 },
    shades: 0,
    gateLocked: true,
    cameraArmed: true,
    speaker: { playing: false, volume: 0.2, track: 0 },
    irrigation: { on: false, minutes: 5 },
  },
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const copyLights = (values) => Object.fromEntries(HAVEN_LIGHT_ZONES.map((id) => [id, { on: values[id] > 0, brightness: values[id] || 0.6 }]));

export function createHavenInitialState() {
  const evening = HAVEN_SCENES.find((scene) => scene.id === "evening");
  return {
    lights: copyLights(evening.lights),
    climate: { ...evening.climate, indoor: 22.4, humidity: 46 },
    shades: { open: evening.shades },
    gate: { locked: evening.gateLocked },
    camera: { armed: evening.cameraArmed },
    speaker: { ...evening.speaker },
    irrigation: { ...evening.irrigation },
    scene: "evening",
    time: evening.time,
    selected: null,
    tab: "home",
    view: { room: "home", nonce: 0 },
    autoRotate: false,
    showHotspots: true,
  };
}

export function isHavenLightZone(id) {
  return HAVEN_LIGHT_ZONES.includes(id);
}

export function deviceIsOn(state, id) {
  if (isHavenLightZone(id)) return state.lights[id]?.on === true;
  if (id === "climate") return state.climate.on;
  if (id === "shades") return state.shades.open > 0.5;
  if (id === "gate") return state.gate.locked;
  if (id === "camera") return state.camera.armed;
  if (id === "speaker") return state.speaker.playing;
  if (id === "irrigation") return state.irrigation.on;
  return false;
}

export function activeDeviceCount(state) {
  return HAVEN_DEVICES.filter((device) => deviceIsOn(state, device.id)).length;
}

export function deviceStatus(state, id) {
  if (isHavenLightZone(id)) {
    const light = state.lights[id];
    return light?.on ? `On · ${Math.round(light.brightness * 100)}%` : "Off";
  }
  if (id === "climate") {
    if (!state.climate.on) return "Off";
    const difference = state.climate.indoor - state.climate.target;
    const mode = difference > 0.25 ? "Cooling" : difference < -0.25 ? "Heating" : "Holding";
    return `${mode} · ${state.climate.target.toFixed(1)}°`;
  }
  if (id === "shades") {
    if (state.shades.open <= 0.01) return "Closed";
    if (state.shades.open >= 0.99) return "Fully open";
    return `${Math.round(state.shades.open * 100)}% open`;
  }
  if (id === "gate") return state.gate.locked ? "Locked" : "Unlocked";
  if (id === "camera") return state.camera.armed ? "Armed · watching" : "Disarmed";
  if (id === "speaker") return `${state.speaker.playing ? "Playing" : "Paused"} · ${HAVEN_TRACKS[state.speaker.track].title}`;
  if (id === "irrigation") return state.irrigation.on ? `Watering · ${state.irrigation.minutes} min` : "Idle";
  return "Unavailable";
}

export function devicePower(id) {
  if (isHavenLightZone(id)) return "Light";
  if (id === "climate") return "Climate";
  if (id === "shades") return "Shading";
  if (id === "gate") return "Access";
  if (id === "camera") return "Security";
  if (id === "speaker") return "Audio";
  return "Water";
}

export function sceneName(id) {
  return HAVEN_SCENES.find((scene) => scene.id === id)?.name || "Your mix";
}

function applyPreset(state, preset) {
  const next = {
    ...state,
    lights: Object.fromEntries(HAVEN_LIGHT_ZONES.map((id) => [id, {
      on: preset.lights[id] > 0,
      brightness: preset.lights[id] || preset.brightness[id],
    }])),
    climate: { ...state.climate, ...preset.climate },
    shades: { open: preset.shades },
    gate: { locked: preset.gateLocked },
    camera: { armed: preset.cameraArmed },
    speaker: { ...preset.speaker },
    irrigation: { ...preset.irrigation },
    scene: preset.id,
    time: preset.time,
  };
  return next;
}

export function havenReducer(state, action) {
  switch (action.type) {
    case "toggleDevice": {
      const id = action.id;
      if (isHavenLightZone(id)) {
        const light = state.lights[id];
        return {
          ...state,
          scene: "custom",
          lights: { ...state.lights, [id]: { ...light, on: !light.on, brightness: !light.on && light.brightness <= 0.02 ? 0.6 : light.brightness } },
        };
      }
      if (id === "climate") return { ...state, scene: "custom", climate: { ...state.climate, on: !state.climate.on } };
      if (id === "shades") return { ...state, scene: "custom", shades: { open: state.shades.open > 0.5 ? 0 : 1 } };
      if (id === "gate") return { ...state, scene: "custom", gate: { locked: !state.gate.locked } };
      if (id === "camera") return { ...state, scene: "custom", camera: { armed: !state.camera.armed } };
      if (id === "speaker") return { ...state, scene: "custom", speaker: { ...state.speaker, playing: !state.speaker.playing } };
      if (id === "irrigation") return { ...state, scene: "custom", irrigation: { ...state.irrigation, on: !state.irrigation.on } };
      return state;
    }
    case "setBrightness": {
      const value = clamp(action.value, 0, 1);
      return {
        ...state,
        scene: "custom",
        lights: { ...state.lights, [action.zone]: { on: value > 0.02, brightness: value } },
      };
    }
    case "setTarget": {
      const target = clamp(Math.round(action.value * 2) / 2, 16, 28);
      return { ...state, scene: "custom", climate: { ...state.climate, target } };
    }
    case "setGateLocked":
      return { ...state, scene: "custom", gate: { locked: Boolean(action.locked) } };
    case "setShadesOpen":
      return { ...state, shades: { open: clamp(Math.round(action.value * 100) / 100, 0, 1) } };
    case "setVolume":
      return { ...state, speaker: { ...state.speaker, volume: clamp(action.value, 0, 1) } };
    case "cycleTrack": {
      const direction = action.direction === -1 ? -1 : 1;
      return { ...state, speaker: { ...state.speaker, track: (state.speaker.track + direction + HAVEN_TRACKS.length) % HAVEN_TRACKS.length } };
    }
    case "setIrrigationMinutes":
      return { ...state, irrigation: { ...state.irrigation, minutes: Math.round(clamp(action.value, 1, 15)) } };
    case "applyScene": {
      const preset = HAVEN_SCENES.find((scene) => scene.id === action.id);
      return preset ? applyPreset(state, preset) : state;
    }
    case "setTime":
      return { ...state, time: action.time, scene: "custom" };
    case "selectDevice":
      return action.id ? { ...state, selected: action.id, tab: "devices" } : { ...state, selected: null };
    case "setTab":
      return { ...state, tab: action.tab };
    case "focusRoom":
      return { ...state, view: { room: action.room, nonce: state.view.nonce + 1 } };
    case "toggleAutoRotate":
      return { ...state, autoRotate: !state.autoRotate };
    case "toggleHotspots":
      return { ...state, showHotspots: !state.showHotspots };
    case "tickIndoor": {
      const ambient = state.time === "night" ? 22.6 : state.time === "dusk" ? 23.4 : 25.2;
      const target = state.climate.on ? state.climate.target : ambient;
      const difference = target - state.climate.indoor;
      if (Math.abs(difference) < 0.02) return state;
      const step = state.climate.on ? 0.07 : 0.035;
      const indoor = Number((state.climate.indoor + Math.sign(difference) * Math.min(Math.abs(difference), step)).toFixed(2));
      return { ...state, climate: { ...state.climate, indoor } };
    }
    default:
      return state;
  }
}

const HOUR_PROFILE = [0.55, 0.48, 0.43, 0.40, 0.41, 0.50, 0.68, 0.92, 1.10, 1.00, 0.84, 0.78, 0.86, 0.78, 0.72, 0.80, 1.05, 1.42, 1.78, 1.68, 1.50, 1.35, 1.12, 0.82];

export function getHavenEnergySummary(state, now = new Date()) {
  const lightingKwh = HAVEN_LIGHT_ZONES.reduce((sum, id) => sum + (state.lights[id].on ? HAVEN_LIGHT_WATTS[id] * (0.3 + 0.7 * state.lights[id].brightness) * 0.0052 : 0), 0);
  const climateKwh = state.climate.on
    ? 2.9 + clamp(23.5 - state.climate.target, 0, 7.5) * 0.3 + (state.climate.indoor > state.climate.target + 0.25 ? 0.25 : 0)
    : 0.12;
  const poolKwh = state.lights.pool.on ? HAVEN_LIGHT_WATTS.pool * (0.3 + 0.7 * state.lights.pool.brightness) * 0.0052 : 0;
  const irrigationKwh = state.irrigation.on ? 0.045 * state.irrigation.minutes : 0.018;
  const speakerKwh = state.speaker.playing ? 0.035 + 0.05 * state.speaker.volume : 0.006;
  const techKwh = 2.35 + speakerKwh + (state.camera.armed ? 0.01 : 0) + (state.gate.locked ? 0.004 : 0);
  const todayKwh = Math.round((lightingKwh + climateKwh + poolKwh + irrigationKwh + techKwh) * 10) / 10;
  const profileTotal = HOUR_PROFILE.reduce((sum, value) => sum + value, 0);
  const hours = HOUR_PROFILE.map((value) => todayKwh * value / profileTotal);
  const liveWatts = Math.round(
    HAVEN_LIGHT_ZONES.reduce((sum, id) => sum + (state.lights[id].on ? HAVEN_LIGHT_WATTS[id] * (0.3 + 0.7 * state.lights[id].brightness) : 0), 0)
    + (state.climate.on ? 520 + clamp(24 - state.climate.target, 0, 8) * 50 + clamp(state.climate.indoor - state.climate.target, 0, 5) * 14 : 0)
    + (state.speaker.playing ? 16 + 24 * state.speaker.volume : 0)
    + (state.irrigation.on ? 240 : 0)
    + (state.camera.armed ? 6 : 0)
    + (state.gate.locked ? 2 : 0)
    + 36,
  );
  const categories = [
    { id: "climate", label: "Climate", kwh: climateKwh, color: "#24402f" },
    { id: "lighting", label: "Lighting", kwh: lightingKwh - poolKwh, color: "#d99a52" },
    { id: "water", label: "Water & pool", kwh: poolKwh + irrigationKwh, color: "#6a9ba0" },
    { id: "tech", label: "Always-on tech", kwh: techKwh, color: "#bdb4a5" },
  ];
  return {
    todayKwh,
    liveWatts,
    cost: todayKwh * 0.24,
    hours,
    currentHour: now.getHours(),
    peakKw: Math.max(...hours) * 1000 / 1000,
    categories,
  };
}

export function formatKw(watts) {
  return `${(watts / 1000).toFixed(2)} kW`;
}
