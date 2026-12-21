import { clamp } from "./math";
import { deviceIsOn, LIGHT_WATTS, LIGHT_ZONES, VENTILATION_WATTS, type HomeState } from "./store";

const HOUR_PROFILE = [0.55, 0.48, 0.43, 0.40, 0.41, 0.50, 0.68, 0.92, 1.10, 1.00, 0.84, 0.78, 0.86, 0.78, 0.72, 0.80, 1.05, 1.42, 1.78, 1.68, 1.50, 1.35, 1.12, 0.82];

export interface EnergyCategory { id: string; label: string; kwh: number; color: string }
export interface EnergySummary {
  todayKwh: number;
  liveWatts: number;
  cost: number;
  hours: number[];
  currentHour: number;
  peakKw: number;
  categories: EnergyCategory[];
}

export function liveWatts(state: HomeState): number {
  return Math.round(
    LIGHT_ZONES.reduce((sum, id) => sum + (state.lights[id].on ? LIGHT_WATTS[id] * (0.3 + 0.7 * state.lights[id].brightness) : 0), 0)
    + (state.climate.on ? 520 + clamp(24 - state.climate.target, 0, 8) * 50 + clamp(state.climate.indoor - state.climate.target, 0, 5) * 14 : 0)
    + (state.speaker.playing ? 16 + 24 * state.speaker.volume : 0)
    + (state.irrigation.on ? 240 : 0)
    + (state.camera.armed ? 6 : 0)
    + (state.gate.locked ? 2 : 0)
    + (deviceIsOn(state, "ventilation") ? VENTILATION_WATTS : 0)
    + 36,
  );
}

export function getEnergySummary(state: HomeState, now = new Date()): EnergySummary {
  const lightingKwh = LIGHT_ZONES.reduce((sum, id) => sum + (state.lights[id].on ? LIGHT_WATTS[id] * (0.3 + 0.7 * state.lights[id].brightness) * 0.0052 : 0), 0);
  const climateKwh = state.climate.on
    ? 2.9 + clamp(23.5 - state.climate.target, 0, 7.5) * 0.3 + (state.climate.indoor > state.climate.target + 0.25 ? 0.25 : 0)
    : 0.12;
  const poolKwh = state.lights.pool.on ? LIGHT_WATTS.pool * (0.3 + 0.7 * state.lights.pool.brightness) * 0.0052 : 0;
  const irrigationKwh = state.irrigation.on ? 0.045 * state.irrigation.minutes : 0.018;
  const speakerKwh = state.speaker.playing ? 0.035 + 0.05 * state.speaker.volume : 0.006;
  const techKwh = 2.35 + speakerKwh + (state.camera.armed ? 0.01 : 0) + (state.gate.locked ? 0.004 : 0);
  const todayKwh = Math.round((lightingKwh + climateKwh + poolKwh + irrigationKwh + techKwh) * 10) / 10;
  const profileTotal = HOUR_PROFILE.reduce((sum, value) => sum + value, 0);
  const hours = HOUR_PROFILE.map((value) => todayKwh * value / profileTotal);
  const categories: EnergyCategory[] = [
    { id: "climate", label: "Climate", kwh: climateKwh, color: "#24402f" },
    { id: "lighting", label: "Lighting", kwh: lightingKwh - poolKwh, color: "#d99a52" },
    { id: "water", label: "Water & pool", kwh: poolKwh + irrigationKwh, color: "#6a9ba0" },
    { id: "tech", label: "Always-on tech", kwh: techKwh, color: "#bdb4a5" },
  ];
  return {
    todayKwh, liveWatts: liveWatts(state), cost: todayKwh * 0.24, hours, currentHour: now.getHours(),
    peakKw: Math.max(...hours), categories,
  };
}

export function formatKw(watts: number): string { return `${(watts / 1000).toFixed(2)} kW`; }
export function hourLabel(hour: number): string {
  if (hour === 0) return "12 am";
  if (hour === 12) return "12 pm";
  return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}
