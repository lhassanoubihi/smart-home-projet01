import catalog from "../../haven/config/catalog.json";

export interface HavenDeviceLink {
  id: string;
  name: string;
  kind: string;
  room: string;
  actuator: string;
  pin: string;
  wokwiPin?: string;
  output: "led" | "relay" | "servo";
  values: string[];
  color: string;
}

export interface HavenSensorLink {
  id: string;
  type: string;
  label: string;
  roomId: string;
  wokwiType: string;
  supplyPin: string;
  signalPin: string;
  signalEndpoint: string;
  signalPin2?: string;
  signalEndpoint2?: string;
  wires: { pin: string; color: string }[];
}

/** Shared Haven catalog used by the UI and mirrored by the standalone backend and shared Wokwi project. */
export const HAVEN_CATALOG = catalog;
export const HAVEN_DEVICE_LINKS = catalog.devices as HavenDeviceLink[];
export const HAVEN_SENSOR_LINKS = catalog.sensors as HavenSensorLink[];
export const HAVEN_DEVICE_BY_ID = Object.fromEntries(HAVEN_DEVICE_LINKS.map((link) => [link.id, link])) as Record<string, HavenDeviceLink>;
export const HAVEN_SENSOR_BY_ID = Object.fromEntries(HAVEN_SENSOR_LINKS.map((link) => [link.id, link])) as Record<string, HavenSensorLink>;
export const HAVEN_DEVICE_IDS = HAVEN_DEVICE_LINKS.map((link) => link.id);
export const HAVEN_SENSOR_IDS = HAVEN_SENSOR_LINKS.map((link) => link.id);
export const HAVEN_SENSOR_WIRE_COUNT = HAVEN_SENSOR_LINKS.reduce((total, sensor) => total + sensor.wires.length, 0);
export const HAVEN_DEVICE_LINK_COUNT = HAVEN_DEVICE_LINKS.length;
export const HAVEN_TOTAL_WIRE_COUNT = HAVEN_SENSOR_WIRE_COUNT + HAVEN_DEVICE_LINK_COUNT;

export function getHavenDeviceLink(id: string): HavenDeviceLink | undefined {
  return HAVEN_DEVICE_BY_ID[id];
}

export function getHavenSensorLink(id: string): HavenSensorLink | undefined {
  return HAVEN_SENSOR_BY_ID[id];
}
