import { withHavenActuator, type HardwareState } from "./hardware";
import { getHavenDeviceLink } from "./havenNetwork";

const LEGACY_ACTUATOR_DEVICES: Record<string, string> = {
  fan: "ventilation",
  pump: "irrigation",
  door: "gate",
  led: "living",
  light_salon: "living",
  light_cuisine: "kitchen",
  light_chambre: "bedroom",
  light_jardin: "garden",
  light_piscine: "pool",
};

/** Record a Haven command without changing the legacy Smart Home demo snapshot. */
export function applyHavenDeviceCommand(state: HardwareState, deviceId: string, value: string): HardwareState {
  const link = getHavenDeviceLink(deviceId);
  if (!link || !link.values.includes(value)) return state;
  return withHavenActuator(state, link.actuator, value);
}

/** Keep the existing Hardware panel commands synchronized with the Haven catalog. */
export function applyHavenDeviceValues(state: HardwareState, values: Record<string, string>): HardwareState {
  return Object.entries(values).reduce(
    (current, [deviceId, value]) => applyHavenDeviceCommand(current, deviceId, value),
    state,
  );
}

export function applyHavenLegacyCommand(state: HardwareState, actuator: string, value: string): HardwareState {
  const deviceId = LEGACY_ACTUATOR_DEVICES[actuator];
  if (!deviceId) return state;
  const link = getHavenDeviceLink(deviceId);
  if (!link) return state;
  const mappedValue = deviceId === "gate"
    ? value === "open" ? "unlocked" : value === "closed" ? "locked" : value
    : value;
  return applyHavenDeviceCommand(state, deviceId, mappedValue);
}
