import type { ReactElement } from "react";
import type { DemoMeasurement, DemoScenario, DemoSnapshot } from "./demo.js";

export interface ModulesPanelSession {
  demo?: boolean;
  role?: string;
  username?: string;
  id?: string;
  token?: string;
  features?: Record<string, boolean>;
  active?: boolean;
}

export interface ModulesPanelProps {
  session: ModulesPanelSession;
  token?: string;
  measurements?: Record<string, DemoMeasurement>;
  actuators?: Record<string, string>;
  device?: DemoSnapshot["device"] | Record<string, unknown>;
  onCommand?: (actuator: string, value: string) => unknown;
  onScenario?: (scenario: DemoScenario) => unknown;
  onProfile?: (profile: unknown) => void;
  refreshKey?: number;
}

declare function ModulesPanel(props: ModulesPanelProps): ReactElement;
export default ModulesPanel;
