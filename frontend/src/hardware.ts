import {
  advanceDemoSnapshot,
  applyDemoBadge,
  applyDemoCommand,
  applyDemoScenario,
  createDemoSnapshot,
  DEMO_RFID_CARDS,
  DEMO_SCENARIOS,
} from "./demo.js";
import type { DemoRfidResult, DemoScenario, DemoSnapshot } from "./demo.js";

export type HardwareMode = "auto" | "manual";
export type HardwareActuatorId = "fan" | "door" | "buzzer" | "pump";
export type HardwareRfidResult = DemoRfidResult;

export interface HardwareState {
  snapshot: DemoSnapshot;
  rfid: HardwareRfidResult | null;
  /** Haven-only ESP32 actuator values, kept separate from the legacy demo snapshot. */
  havenActuators: Record<string, string>;
}

export const HARDWARE_CONTROLLER = {
  name: "ESP32 DevKit v1",
  mqtt: "MQTT · haven/haven01",
  rfid: "MFRC522 · demo",
  camera: "ESP32-CAM · Haven relay",
} as const;

export { DEMO_RFID_CARDS, DEMO_SCENARIOS };
export { DEMO_RFID_CARDS as RFID_DEMO_CARDS };
export type { DemoScenario };

export function createInitialHardwareState(): HardwareState {
  return { snapshot: createDemoSnapshot(), rfid: null, havenActuators: {} };
}

export function withHavenActuator(state: HardwareState, actuator: string, value: string): HardwareState {
  return { ...state, havenActuators: { ...state.havenActuators, [actuator]: value } };
}

export function applyHardwareCommand(state: HardwareState, actuator: string, value: string): HardwareState {
  return { ...state, snapshot: applyDemoCommand(state.snapshot, actuator, value) };
}

export function applyHardwareScenario(state: HardwareState, scenario: DemoScenario): HardwareState {
  return { ...state, snapshot: applyDemoScenario(state.snapshot, scenario) };
}

export function applyHardwareBadge(state: HardwareState, uid: string): HardwareState {
  const result = applyDemoBadge(state.snapshot, uid);
  return { ...state, snapshot: result.snapshot, rfid: result.rfid };
}

export function advanceHardware(state: HardwareState): HardwareState {
  return { ...state, snapshot: advanceDemoSnapshot(state.snapshot) };
}

export function hardwareIsOn(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "on" || value === "open";
}

export function rfidDemoResult(uid: string): HardwareRfidResult {
  return applyDemoBadge(null, uid).rfid;
}

export function toggleHardwareActuator(state: HardwareState, id: HardwareActuatorId): HardwareState {
  const active = hardwareIsOn(state.snapshot.device.state.actuators[id]);
  const value = id === "door" ? (active ? "closed" : "open") : (active ? "off" : "on");
  return applyHardwareCommand(state, id, value);
}

export function setHardwareMode(state: HardwareState, mode: HardwareMode): HardwareState {
  return applyHardwareCommand(state, "mode", mode);
}
