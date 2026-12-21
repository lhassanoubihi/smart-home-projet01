import type { ReactElement } from "react";
import type { Esp32Measurement, Esp32Sensor } from "./esp32Sensors.js";

export interface Esp32SensorCatalogProps {
  measurements?: Record<string, Esp32Measurement>;
  connected?: boolean;
  demo?: boolean;
  selectedId?: string | null;
  markersVisible?: boolean;
  onToggleMarkers?: (visible: boolean) => void;
  onSelect?: (sensor: Esp32Sensor) => void;
}

declare function Esp32SensorCatalog(props: Esp32SensorCatalogProps): ReactElement;
export default Esp32SensorCatalog;
