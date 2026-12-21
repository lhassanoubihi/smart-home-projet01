import { create } from "zustand";
import {
  advanceHardware,
  applyHardwareBadge,
  applyHardwareCommand,
  applyHardwareScenario,
  createInitialHardwareState,
  hardwareIsOn,
  setHardwareMode as applyHardwareMode,
  toggleHardwareActuator as applyHardwareToggle,
  type DemoScenario,
  type HardwareActuatorId,
  type HardwareMode,
  type HardwareState,
} from "./hardware";
import { applyHavenDeviceCommand, applyHavenDeviceValues, applyHavenLegacyCommand } from "./havenControl";
import { HAVEN_DEVICE_LINKS } from "./havenNetwork";
import { sendHavenDeviceCommand } from "./havenApi";

export type LightZone = "living" | "kitchen" | "dining" | "bedroom" | "garden" | "pool";
export type RoomId = "living" | "kitchen" | "dining" | "bedroom" | "garden";
export type ViewRoom = RoomId | "home";
export type TimeOfDay = "day" | "dusk" | "night";
export type PanelTab = "home" | "devices" | "energy" | "hardware";
export type PresetSceneId = "morning" | "evening" | "cinema" | "away" | "sleep";
export type SceneId = PresetSceneId | "custom";
export type DeviceKind = "light" | "climate" | "shades" | "lock" | "camera" | "speaker" | "irrigation" | "ventilation";
export type DeviceId = LightZone | "climate" | "shades" | "gate" | "camera" | "speaker" | "irrigation" | "ventilation";
export const VENTILATION_DEVICE_ID = "ventilation" as const;

export interface LightState { on: boolean; brightness: number }
export interface Room { id: RoomId; label: string; deviceIds: DeviceId[] }
export interface Device { id: DeviceId; name: string; kind: DeviceKind; room: RoomId }
export interface Track { title: string; artist: string; duration: string }
export interface ScenePreset {
  id: PresetSceneId;
  name: string;
  note: string;
  time: TimeOfDay;
  lights: Record<LightZone, number>;
  brightness: Record<LightZone, number>;
  climate: { on: boolean; target: number };
  shades: number;
  gateLocked: boolean;
  cameraArmed: boolean;
  speaker: { playing: boolean; volume: number; track: number };
  irrigation: { on: boolean; minutes: number };
}

export const LIGHT_ZONES: LightZone[] = ["living", "kitchen", "dining", "bedroom", "garden", "pool"];
export const ROOM_IDS: RoomId[] = ["living", "kitchen", "dining", "bedroom", "garden"];
export const ROOMS: Room[] = [
  { id: "living", label: "Living room", deviceIds: ["living", "climate", "ventilation"] },
  { id: "kitchen", label: "Kitchen", deviceIds: ["kitchen", "speaker"] },
  { id: "dining", label: "Dining room", deviceIds: ["dining"] },
  { id: "bedroom", label: "Bedroom", deviceIds: ["bedroom", "shades"] },
  { id: "garden", label: "Garden & pool", deviceIds: ["garden", "pool", "irrigation", "gate", "camera"] },
];
export const DEVICES: Device[] = [
  { id: "living", name: "Floor lamp", kind: "light", room: "living" },
  { id: "climate", name: "Climate", kind: "climate", room: "living" },
  { id: "ventilation", name: "Ventilation", kind: "ventilation", room: "living" },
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
export const DEVICE_BY_ID = Object.fromEntries(DEVICES.map((device) => [device.id, device])) as Record<DeviceId, Device>;
export const TRACKS: Track[] = [
  { title: "Small Hours", artist: "Marlow", duration: "3:42" },
  { title: "Golden Hour", artist: "Aster Vale", duration: "4:08" },
  { title: "Slow Tide", artist: "Marlow", duration: "3:21" },
];
export const LIGHT_WATTS: Record<LightZone, number> = { living: 32, kitchen: 40, dining: 26, bedroom: 22, garden: 30, pool: 36 };
export const VENTILATION_WATTS = 12;
export const WEATHER = {
  day: { temperature: 24, label: "Sunny", greeting: "Good morning" },
  dusk: { temperature: 18, label: "Golden hour", greeting: "Good evening" },
  night: { temperature: 12, label: "Clear sky", greeting: "Good night" },
} as const;
export const TIME_OPTIONS: { id: TimeOfDay; label: string }[] = [
  { id: "day", label: "Day" }, { id: "dusk", label: "Dusk" }, { id: "night", label: "Night" },
];

const REMEMBERED_BRIGHTNESS: Record<LightZone, number> = { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 };
export const SCENES: ScenePreset[] = [
  {
    id: "morning", name: "Morning", note: "A soft start. The house wakes gently.", time: "day",
    lights: { living: 0.35, kitchen: 0.7, dining: 0.55, bedroom: 0, garden: 0, pool: 0 }, brightness: REMEMBERED_BRIGHTNESS,
    climate: { on: true, target: 22 }, shades: 1, gateLocked: true, cameraArmed: false,
    speaker: { playing: true, volume: 0.4, track: 0 }, irrigation: { on: true, minutes: 4 },
  },
  {
    id: "evening", name: "Evening", note: "Lamps low, the garden still awake.", time: "dusk",
    lights: { living: 0.8, kitchen: 0.7, dining: 0.9, bedroom: 0.35, garden: 0.8, pool: 0.6 }, brightness: REMEMBERED_BRIGHTNESS,
    climate: { on: true, target: 22 }, shades: 0.65, gateLocked: true, cameraArmed: false,
    speaker: { playing: true, volume: 0.45, track: 1 }, irrigation: { on: false, minutes: 5 },
  },
  {
    id: "cinema", name: "Cinema", note: "The lights go down. The story begins.", time: "night",
    lights: { living: 0.22, kitchen: 0, dining: 0.3, bedroom: 0, garden: 0.35, pool: 0.8 }, brightness: REMEMBERED_BRIGHTNESS,
    climate: { on: true, target: 22 }, shades: 0, gateLocked: true, cameraArmed: false,
    speaker: { playing: true, volume: 0.6, track: 2 }, irrigation: { on: false, minutes: 5 },
  },
  {
    id: "away", name: "Away", note: "A quiet house, carefully watched.", time: "day",
    lights: { living: 0, kitchen: 0, dining: 0, bedroom: 0, garden: 0, pool: 0 }, brightness: REMEMBERED_BRIGHTNESS,
    climate: { on: true, target: 26 }, shades: 0.2, gateLocked: true, cameraArmed: true,
    speaker: { playing: false, volume: 0.35, track: 0 }, irrigation: { on: false, minutes: 5 },
  },
  {
    id: "sleep", name: "Sleep", note: "Nothing to do. Everything is calm.", time: "night",
    lights: { living: 0, kitchen: 0, dining: 0, bedroom: 0.18, garden: 0.35, pool: 0.5 }, brightness: REMEMBERED_BRIGHTNESS,
    climate: { on: true, target: 19 }, shades: 0, gateLocked: true, cameraArmed: true,
    speaker: { playing: false, volume: 0.2, track: 0 }, irrigation: { on: false, minutes: 5 },
  },
];

export function getScene(id: SceneId): ScenePreset | undefined { return SCENES.find((scene) => scene.id === id); }
export const isLightZone = (id: string): id is LightZone => LIGHT_ZONES.includes(id as LightZone);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const copyLights = (values: Record<LightZone, number>): Record<LightZone, LightState> => Object.fromEntries(
  LIGHT_ZONES.map((id) => [id, { on: values[id] > 0, brightness: values[id] || REMEMBERED_BRIGHTNESS[id] }]),
) as Record<LightZone, LightState>;

export interface HomeState {
  lights: Record<LightZone, LightState>;
  climate: { on: boolean; target: number; indoor: number; humidity: number };
  shades: { open: number };
  gate: { locked: boolean };
  camera: { armed: boolean };
  speaker: { playing: boolean; volume: number; track: number };
  irrigation: { on: boolean; minutes: number };
  hardware: HardwareState;
  scene: SceneId;
  time: TimeOfDay;
  selected: DeviceId | null;
  selectedSensor: string | null;
  tab: PanelTab;
  view: { room: ViewRoom; nonce: number };
  autoRotate: boolean;
  showHotspots: boolean;
  toggleDevice: (id: DeviceId) => void;
  setBrightness: (zone: LightZone, value: number) => void;
  setTarget: (value: number) => void;
  setShadesOpen: (value: number) => void;
  setVolume: (value: number) => void;
  cycleTrack: (direction: 1 | -1) => void;
  setIrrigationMinutes: (value: number) => void;
  commandHardware: (actuator: string, value: string) => boolean;
  toggleHardwareActuator: (id: HardwareActuatorId) => void;
  setHardwareMode: (mode: HardwareMode) => void;
  runHardwareScenario: (scenario: DemoScenario) => boolean;
  simulateRfid: (uid: string) => boolean;
  tickHardware: () => void;
  applyScene: (id: PresetSceneId) => void;
  setTime: (time: TimeOfDay) => void;
  selectDevice: (id: DeviceId | null) => void;
  selectSensor: (id: string | null) => void;
  setTab: (tab: PanelTab) => void;
  focusRoom: (room: ViewRoom) => void;
  toggleAutoRotate: () => void;
  toggleHotspots: () => void;
  tickIndoor: () => void;
}

function withHavenDeviceCommand(
  state: HomeState,
  deviceId: DeviceId,
  value: string,
  patch: Partial<HomeState> = {},
  hardware: HardwareState = state.hardware,
): Partial<HomeState> {
  return { ...patch, hardware: applyHavenDeviceCommand(hardware, deviceId, value) };
}

const initial = getScene("evening")!;
const initialHardware = createInitialHardwareState();
const initialHavenValues: Record<string, string> = {
  living: initial.lights.living > 0 ? "on" : "off",
  climate: initial.climate.on ? "on" : "off",
  ventilation: hardwareIsOn(initialHardware.snapshot.device.state.actuators.fan) ? "on" : "off",
  kitchen: initial.lights.kitchen > 0 ? "on" : "off",
  speaker: initial.speaker.playing ? "on" : "off",
  dining: initial.lights.dining > 0 ? "on" : "off",
  bedroom: initial.lights.bedroom > 0 ? "on" : "off",
  shades: initial.shades > 0.5 ? "open" : "closed",
  garden: initial.lights.garden > 0 ? "on" : "off",
  pool: initial.lights.pool > 0 ? "on" : "off",
  irrigation: initial.irrigation.on ? "on" : "off",
  gate: initial.gateLocked ? "locked" : "unlocked",
  camera: initial.cameraArmed ? "on" : "off",
};
const initialState = {
  lights: copyLights(initial.lights),
  climate: { ...initial.climate, indoor: 22.4, humidity: 46 },
  shades: { open: initial.shades }, gate: { locked: initial.gateLocked }, camera: { armed: initial.cameraArmed },
  speaker: { ...initial.speaker }, irrigation: { ...initial.irrigation }, hardware: applyHavenDeviceValues(initialHardware, initialHavenValues), scene: "evening" as SceneId, time: initial.time,
  selected: null as DeviceId | null, selectedSensor: "mq2" as string | null, tab: "home" as PanelTab, view: { room: "home" as ViewRoom, nonce: 0 },
  autoRotate: false, showHotspots: true,
};

function applyPreset(state: HomeState, preset: ScenePreset): Partial<HomeState> {
  return {
    lights: Object.fromEntries(LIGHT_ZONES.map((id) => [id, { on: preset.lights[id] > 0, brightness: preset.lights[id] || preset.brightness[id] }])) as Record<LightZone, LightState>,
    climate: { ...state.climate, ...preset.climate }, shades: { open: preset.shades }, gate: { locked: preset.gateLocked },
    camera: { armed: preset.cameraArmed }, speaker: { ...preset.speaker }, irrigation: { ...preset.irrigation }, scene: preset.id, time: preset.time,
  };
}

export const useHome = create<HomeState>()((set) => ({
  ...initialState,
  toggleDevice: (id) => set((state) => {
    let value = "off";
    let patch: Partial<HomeState> = {};
    if (isLightZone(id)) {
      const light = state.lights[id];
      const nextOn = !light.on;
      value = nextOn ? "on" : "off";
      patch.lights = { ...state.lights, [id]: { ...light, on: nextOn, brightness: !nextOn && light.brightness <= 0.02 ? 0.6 : light.brightness } };
    } else if (id === "climate") {
      value = state.climate.on ? "off" : "on";
      patch.climate = { ...state.climate, on: !state.climate.on };
    } else if (id === "shades") {
      const open = state.shades.open > 0.5 ? 0 : 1;
      value = open > 0.5 ? "open" : "closed";
      patch.shades = { open };
    } else if (id === "gate") {
      const locked = !state.gate.locked;
      value = locked ? "locked" : "unlocked";
      patch.gate = { locked };
    } else if (id === "camera") {
      value = state.camera.armed ? "off" : "on";
      patch.camera = { armed: !state.camera.armed };
    } else if (id === "speaker") {
      value = state.speaker.playing ? "off" : "on";
      patch.speaker = { ...state.speaker, playing: !state.speaker.playing };
    } else if (id === "irrigation") {
      value = state.irrigation.on ? "off" : "on";
      patch.irrigation = { ...state.irrigation, on: !state.irrigation.on };
    } else if (id === VENTILATION_DEVICE_ID) {
      const toggled = applyHardwareToggle(state.hardware, "fan");
      const hardware = applyHavenLegacyCommand(toggled, "fan", toggled.snapshot.device.state.actuators.fan);
      return { scene: "custom", hardware };
    } else {
      return state;
    }
    return withHavenDeviceCommand(state, id, value, { ...patch, scene: "custom" });
  }),
  setBrightness: (zone, value) => set((state) => {
    const brightness = clamp(value, 0, 1);
    const on = brightness > 0.02;
    return withHavenDeviceCommand(state, zone, on ? "on" : "off", {
      scene: "custom",
      lights: { ...state.lights, [zone]: { on, brightness } },
    });
  }),
  setTarget: (value) => set((state) => withHavenDeviceCommand(state, "climate", state.climate.on ? "on" : "off", {
    scene: "custom",
    climate: { ...state.climate, target: clamp(Math.round(value * 2) / 2, 16, 28) },
  })),
  setShadesOpen: (value) => set((state) => {
    const open = clamp(Math.round(value * 100) / 100, 0, 1);
    return withHavenDeviceCommand(state, "shades", open > 0.5 ? "open" : "closed", { shades: { open } });
  }),
  setVolume: (value) => set((state) => withHavenDeviceCommand(state, "speaker", state.speaker.playing ? "on" : "off", {
    speaker: { ...state.speaker, volume: clamp(value, 0, 1) },
  })),
  cycleTrack: (direction) => set((state) => withHavenDeviceCommand(state, "speaker", state.speaker.playing ? "on" : "off", {
    speaker: { ...state.speaker, track: (state.speaker.track + direction + TRACKS.length) % TRACKS.length },
  })),
  setIrrigationMinutes: (value) => set((state) => withHavenDeviceCommand(state, "irrigation", state.irrigation.on ? "on" : "off", {
    irrigation: { ...state.irrigation, minutes: Math.round(clamp(value, 1, 15)) },
  })),
  commandHardware: (actuator, value) => {
    let accepted = false;
    set((state) => {
      const applied = applyHardwareCommand(state.hardware, actuator, value);
      const hardware = applyHavenLegacyCommand(applied, actuator, applied.snapshot.device.state.actuators[actuator] ?? value);
      accepted = hardware.snapshot.commandStatus !== "rejected";
      const patch: Partial<HomeState> = { hardware };
      if (actuator === "pump") {
        patch.irrigation = { ...state.irrigation, on: hardware.snapshot.device.state.actuators.pump === "on" };
      }
      if (actuator === "fan") patch.scene = "custom";
      if (actuator === "door") {
        patch.gate = { ...state.gate, locked: hardware.snapshot.device.state.actuators.door !== "open" };
      }
      return patch;
    });
    return accepted;
  },
  toggleHardwareActuator: (id) => set((state) => {
    const applied = applyHardwareToggle(state.hardware, id);
    const hardware = applyHavenLegacyCommand(applied, id, applied.snapshot.device.state.actuators[id]);
    const patch: Partial<HomeState> = { hardware };
    if (id === "pump") {
      patch.irrigation = { ...state.irrigation, on: hardware.snapshot.device.state.actuators.pump === "on" };
    }
    if (id === "fan") patch.scene = "custom";
    if (id === "door") {
      patch.gate = { ...state.gate, locked: hardware.snapshot.device.state.actuators.door !== "open" };
    }
    return patch;
  }),
  setHardwareMode: (mode) => set((state) => ({
    hardware: applyHardwareMode(state.hardware, mode),
  })),
  runHardwareScenario: (scenario) => {
    let accepted = false;
    set((state) => {
      let hardware = applyHardwareScenario(state.hardware, scenario);
      (["fan", "pump", "door"] as const).forEach((actuator) => {
        hardware = applyHavenLegacyCommand(hardware, actuator, hardware.snapshot.device.state.actuators[actuator]);
      });
      accepted = hardware.snapshot.commandStatus !== "rejected";
      return {
        hardware,
        irrigation: { ...state.irrigation, on: hardware.snapshot.device.state.actuators.pump === "on" },
        scene: "custom" as SceneId,
      };
    });
    return accepted;
  },
  simulateRfid: (uid) => {
    let granted = false;
    set((state) => {
      let hardware = applyHardwareBadge(state.hardware, uid);
      granted = hardware.rfid?.granted === true;
      if (granted) hardware = applyHavenLegacyCommand(hardware, "door", "open");
      return {
        hardware,
        ...(granted ? { gate: { ...state.gate, locked: false } } : {}),
      };
    });
    return granted;
  },
  tickHardware: () => set((state) => ({ hardware: advanceHardware(state.hardware) })),
  applyScene: (id) => set((state) => {
    const preset = getScene(id);
    if (!preset) return state;
    const values: Record<string, string> = {
      living: preset.lights.living > 0 ? "on" : "off",
      climate: preset.climate.on ? "on" : "off",
      ventilation: hardwareIsOn(state.hardware.snapshot.device.state.actuators.fan) ? "on" : "off",
      kitchen: preset.lights.kitchen > 0 ? "on" : "off",
      speaker: preset.speaker.playing ? "on" : "off",
      dining: preset.lights.dining > 0 ? "on" : "off",
      bedroom: preset.lights.bedroom > 0 ? "on" : "off",
      shades: preset.shades > 0.5 ? "open" : "closed",
      garden: preset.lights.garden > 0 ? "on" : "off",
      pool: preset.lights.pool > 0 ? "on" : "off",
      irrigation: preset.irrigation.on ? "on" : "off",
      gate: preset.gateLocked ? "locked" : "unlocked",
      camera: preset.cameraArmed ? "on" : "off",
    };
    return { ...applyPreset(state, preset), hardware: applyHavenDeviceValues(state.hardware, values) };
  }),
  setTime: (time) => set({ time, scene: "custom" }),
  selectDevice: (id) => set((state) => id ? { selected: id, selectedSensor: null, tab: "devices" } : { selected: null, selectedSensor: null, tab: state.tab }),
  selectSensor: (id) => set((state) => id ? { selected: null, selectedSensor: id, tab: "hardware" } : { selectedSensor: null, tab: state.tab }),
  setTab: (tab) => set({ tab }),
  focusRoom: (room) => set((state) => ({ view: { room, nonce: state.view.nonce + 1 } })),
  toggleAutoRotate: () => set((state) => ({ autoRotate: !state.autoRotate })),
  toggleHotspots: () => set((state) => ({ showHotspots: !state.showHotspots })),
  tickIndoor: () => set((state) => {
    const ambient = state.time === "night" ? 22.6 : state.time === "dusk" ? 23.4 : 25.2;
    const target = state.climate.on ? state.climate.target : ambient;
    const difference = target - state.climate.indoor;
    if (Math.abs(difference) < 0.02) return {};
    const step = state.climate.on ? 0.07 : 0.035;
    const indoor = Number((state.climate.indoor + Math.sign(difference) * Math.min(Math.abs(difference), step)).toFixed(2));
    return { climate: { ...state.climate, indoor } };
  }),
}));

// Optional backend bridge: local state remains authoritative in demo mode.
// The subscription also covers presets and Hardware-panel synchronization.
if (typeof window !== "undefined") {
  useHome.subscribe((state, previous) => {
    HAVEN_DEVICE_LINKS.forEach((link) => {
      const value = state.hardware.havenActuators[link.actuator];
      if (value && value !== previous.hardware.havenActuators[link.actuator]) {
        void sendHavenDeviceCommand(link.id, value);
      }
    });
  });
}

export function deviceIsOn(state: Pick<HomeState, "lights" | "climate" | "shades" | "gate" | "camera" | "speaker" | "irrigation" | "hardware">, id: DeviceId): boolean {
  if (isLightZone(id)) return state.lights[id]?.on === true;
  if (id === "climate") return state.climate.on;
  if (id === "shades") return state.shades.open > 0.5;
  if (id === "gate") return state.gate.locked;
  if (id === "camera") return state.camera.armed;
  if (id === "speaker") return state.speaker.playing;
  if (id === "irrigation") return state.irrigation.on;
  if (id === VENTILATION_DEVICE_ID) return hardwareIsOn(state.hardware.snapshot.device.state.actuators.fan);
  return false;
}
export function activeDeviceCount(state: HomeState): number { return DEVICES.filter((device) => deviceIsOn(state, device.id)).length; }
export function deviceStatus(state: HomeState, id: DeviceId): string {
  if (isLightZone(id)) { const light = state.lights[id]; return light?.on ? `On · ${Math.round(light.brightness * 100)}%` : "Off"; }
  if (id === "climate") {
    if (!state.climate.on) return "Off";
    const difference = state.climate.indoor - state.climate.target;
    const mode = difference > 0.25 ? "Cooling" : difference < -0.25 ? "Heating" : "Holding";
    return `${mode} · ${state.climate.target.toFixed(1)}°`;
  }
  if (id === "shades") { if (state.shades.open <= 0.01) return "Closed"; if (state.shades.open >= 0.99) return "Fully open"; return `${Math.round(state.shades.open * 100)}% open`; }
  if (id === "gate") return state.gate.locked ? "Locked" : "Unlocked";
  if (id === "camera") return state.camera.armed ? "Armed · watching" : "Disarmed";
  if (id === "speaker") return `${state.speaker.playing ? "Playing" : "Paused"} · ${TRACKS[state.speaker.track].title}`;
  if (id === "irrigation") return state.irrigation.on ? `Watering · ${state.irrigation.minutes} min` : "Idle";
  if (id === VENTILATION_DEVICE_ID) return deviceIsOn(state, id) ? "Running · ESP32 fan" : "Off · ESP32 fan";
  return "Unavailable";
}
export function devicePower(id: DeviceId): string {
  if (isLightZone(id)) return "Light"; if (id === "climate") return "Climate"; if (id === "shades") return "Shading";
  if (id === "gate") return "Access"; if (id === "camera") return "Security"; if (id === "speaker") return "Audio";
  if (id === VENTILATION_DEVICE_ID) return "Air";
  return "Water";
}
export function sceneName(id: SceneId): string { return getScene(id)?.name || "Your mix"; }
