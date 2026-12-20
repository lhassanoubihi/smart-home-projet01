import {
  Activity,
  Cpu,
  DoorOpen,
  Droplets,
  Ruler,
  Sun,
  Thermometer,
  Waves,
  Wind,
} from "lucide-react";

const ICONS = {
  dht: Thermometer,
  ldr: Sun,
  pir: Activity,
  sr04: Ruler,
  mq2: Wind,
  soil: Droplets,
  pm25: Waves,
  contact: DoorOpen,
};

export default function SensorIcon({ sensor, size = 18, ...props }) {
  const Icon = ICONS[sensor?.type] || Cpu;
  return <Icon size={size} strokeWidth={1.65} aria-hidden="true" {...props} />;
}
