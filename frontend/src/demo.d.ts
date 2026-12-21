export type DemoMode = "auto" | "manual";
export type DemoRfidRole = "admin" | "resident" | "invite" | "unknown";

export interface DemoMeasurement {
  value: unknown;
  unit?: string;
  timestamp?: string;
}

export interface DemoSnapshot {
  device: {
    id?: string;
    name?: string;
    online: boolean;
    last_seen?: string;
    state: {
      mode: DemoMode;
      actuators: Record<string, string>;
    };
  };
  measurements: Record<string, DemoMeasurement>;
  history?: Record<string, DemoMeasurement[]>;
  events?: Array<{ id: string; type: string; detail: string; timestamp: string }>;
  simulation?: Record<string, unknown>;
  commandStatus?: string;
  commandReason?: string;
  [key: string]: unknown;
}

export interface DemoScenario {
  id: string;
  label: string;
  description: string;
  commands: Array<{ actuator: string; value: string }>;
  demoOnly?: boolean;
}

export interface DemoRfidCard {
  uid: string;
  role: DemoRfidRole;
  active: boolean;
}

export interface DemoRfidResult {
  uid: string;
  role: DemoRfidRole;
  granted: boolean;
}

export const DEMO_SCENARIOS: DemoScenario[];
export const DEMO_PREVIEW_STATE: { mode: DemoMode; actuators: Record<string, string> };
export const DEMO_RFID_CARDS: readonly DemoRfidCard[];

export function createDemoSnapshot(now?: Date): DemoSnapshot;
export function advanceDemoSnapshot(previous: DemoSnapshot | null | undefined, now?: Date): DemoSnapshot;
export function applyDemoCommand(previous: DemoSnapshot | null | undefined, actuator: string, value: string, now?: Date): DemoSnapshot;
export function applyDemoScenario(previous: DemoSnapshot | null | undefined, scenario: DemoScenario, now?: Date): DemoSnapshot;
export function applyDemoBadge(previous: DemoSnapshot | null | undefined, uid: string, now?: Date): { snapshot: DemoSnapshot; rfid: DemoRfidResult };
export function makeDemoPrediction(modelId: string, snapshot: DemoSnapshot | null | undefined): unknown;
