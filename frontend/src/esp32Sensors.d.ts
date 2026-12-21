export interface Esp32Wire {
  pin: string;
  color: string;
}

export interface Esp32Sensor {
  id: string;
  type: string;
  roomId: string;
  roomLabel: string;
  label: string;
  hardware: string;
  moduleLabel: string;
  subtitle: string;
  mount: string;
  measurementLabel: string;
  measurementKeys: string[];
  meaning: string;
  tone: string;
  wires: Esp32Wire[];
  plan: { x: number; y: number };
  height: number;
  mountOffset?: number;
  rotation: number;
  route: Array<{ x: number; y: number; h: number }>;
}

export interface Esp32Measurement {
  value: unknown;
  unit?: string;
  timestamp?: string;
}

export interface Esp32SensorReading {
  key: string;
  reading: Esp32Measurement | undefined;
  available: boolean;
}

export interface Esp32SensorState {
  active: boolean;
  available: boolean;
  online: boolean;
  value: string;
  status: string;
  reason: string;
  readings: Esp32SensorReading[];
}

export const ESP32_SENSORS: Esp32Sensor[];
export const ESP32_SENSOR_BY_ID: Record<string, Esp32Sensor>;

export function formatEsp32Measurement(key: string, reading: Esp32Measurement): string;
export function getEsp32SensorState(
  sensor: Esp32Sensor,
  measurements?: Record<string, Esp32Measurement>,
  options?: { online?: boolean },
): Esp32SensorState;
export function getEsp32SensorMarkerPosition(
  sensor: Esp32Sensor,
  lift?: number,
): { x: number; y: number; z: number };
