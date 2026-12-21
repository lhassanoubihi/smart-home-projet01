import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  Bed, Camera, ChevronRight, Cpu, DoorOpen, Droplets, Fan, Leaf, Lightbulb, Lock, Moon,
  Pause, Play, Plus, Minus, ShieldCheck, SkipBack, SkipForward, SlidersHorizontal,
  Sofa, Sprout, Sun, Sunset, Thermometer, Unlock, Utensils, Volume2, Waves, Zap,
} from "lucide-react";
import {
  activeDeviceCount, deviceIsOn, deviceStatus, DEVICES, DEVICE_BY_ID, getScene,
  isLightZone, ROOMS, SCENES, TRACKS, type DeviceId, type HomeState, type PanelTab,
} from "../store";
import { formatKw, getEnergySummary, hourLabel } from "../energy.ts";
import HardwarePanel from "./HardwarePanel";
import type { ViewRoom } from "../store";

const ROOM_ICONS = { living: Sofa, kitchen: Utensils, dining: Utensils, bedroom: Bed, garden: Sprout } as const;
const DEVICE_ICONS: Record<DeviceId, typeof Lightbulb> = {
  living: Lightbulb, climate: Thermometer, kitchen: Lightbulb, speaker: Volume2, dining: Lightbulb,
  bedroom: Bed, shades: SlidersHorizontal, garden: Sprout, pool: Waves, irrigation: Droplets, gate: DoorOpen, camera: Camera, ventilation: Fan,
};
const MOMENT_ICONS = { morning: Sun, evening: Sunset, cinema: Play, away: ShieldCheck, sleep: Moon } as const;

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`haven-switch ${checked ? "on" : ""}`} onClick={onChange}><span /></button>;
}
function QuickButton({ active = false, children, onClick, label, disabled = false }: { active?: boolean; children: ReactNode; onClick: () => void; label?: string; disabled?: boolean }) {
  return <button type="button" className={`haven-quick ${active ? "active" : ""}`} onClick={onClick} aria-label={label} disabled={disabled}>{children}</button>;
}
function RangeRow({ label, value, min = 0, max = 1, step = 0.01, display, onChange, disabled = false }: { label: string; value: number; min?: number; max?: number; step?: number; display?: string; onChange: (value: number) => void; disabled?: boolean }) {
  const percentage = ((value - min) / (max - min)) * 100;
  return <label className="haven-range-row"><span><span>{label}</span><strong>{display ?? `${Math.round(value * 100)}%`}</strong></span><input type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label} style={{ "--range-fill": `${percentage}%` } as CSSProperties} onChange={(event) => onChange(Number(event.target.value))} /></label>;
}
function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`haven-card ${className}`}>{children}</section>;
}

function Moments({ state }: { state: HomeState }) {
  const current = getScene(state.scene);
  return <Card className="haven-moments-card"><div className="haven-card-heading"><div><h2>Moments</h2><p>{current?.note || "Your own blend. Pick a moment to reset the whole house."}</p></div></div><div className="haven-moment-grid">{SCENES.map((scene) => {
    const Icon = MOMENT_ICONS[scene.id]; const active = state.scene === scene.id;
    return <button type="button" key={scene.id} className={`haven-moment ${active ? "active" : ""}`} aria-pressed={active} title={scene.note} onClick={() => state.applyScene(scene.id)}><span><Icon size={16} strokeWidth={1.7} aria-hidden="true" /></span><small>{scene.name}</small></button>;
  })}</div></Card>;
}

function Climate({ state }: { state: HomeState }) {
  const { climate } = state;
  const progress = (climate.target - 16) / 12;
  const difference = climate.indoor - climate.target;
  const status = !climate.on ? "Climate is resting" : difference > 0.25 ? "Cooling gently" : difference < -0.25 ? "Warming gently" : "Holding steady";
  return <Card className="haven-climate-card"><div className="haven-card-heading"><div><h2>Indoor climate</h2><p>Live from the wall thermostat.</p></div><Switch checked={climate.on} label="Toggle climate" onChange={() => state.toggleDevice("climate")} /></div><div className="haven-climate-body"><div className="haven-climate-dial" role="img" aria-label={`Target temperature ${climate.target} degrees`}><svg viewBox="0 0 140 140" aria-hidden="true"><circle className="haven-dial-track" cx="70" cy="70" r="54" pathLength="300" transform="rotate(135 70 70)" /><circle className="haven-dial-value" cx="70" cy="70" r="54" pathLength="300" strokeDasharray={`${Math.max(0, Math.min(1, progress)) * 225} 300`} transform="rotate(135 70 70)" />{[0, 1, 2, 3, 4, 5, 6].map((tick) => <circle key={tick} className="haven-dial-tick" cx={70 + Math.cos((135 + tick * 45) * Math.PI / 180) * 54} cy={70 + Math.sin((135 + tick * 45) * Math.PI / 180) * 54} r="1.4" />)}</svg><div><strong>{climate.target.toFixed(1)}<small>°</small></strong><span>TARGET</span></div></div><div className="haven-climate-copy"><strong>{status}</strong><p>The house is {climate.indoor.toFixed(1)}° indoors at {climate.humidity}% humidity.</p><div className="haven-stepper"><button type="button" aria-label="Decrease target temperature" title="Decrease target temperature" onClick={() => state.setTarget(climate.target - 0.5)}><Minus size={15} aria-hidden="true" /></button><span>Set {climate.target.toFixed(1)}°</span><button type="button" aria-label="Increase target temperature" title="Increase target temperature" onClick={() => state.setTarget(climate.target + 0.5)}><Plus size={15} aria-hidden="true" /></button></div><small>16° — 28°</small></div></div></Card>;
}

function Rooms({ state, onFocusRoom }: { state: HomeState; onFocusRoom: (room: ViewRoom) => void }) {
  return <Card className="haven-rooms-card"><div className="haven-card-heading"><div><h2>Rooms <span className="haven-soft-badge">5 spaces</span></h2><p>Tap a space to glide the camera inside.</p></div></div><div className="haven-room-list">{ROOMS.map((room) => {
    const Icon = ROOM_ICONS[room.id]; const active = room.deviceIds.filter((id) => deviceIsOn(state, id)).length;
    return <button type="button" key={room.id} className="haven-room-row" onClick={() => onFocusRoom(room.id)}><span className="haven-room-icon"><Icon size={17} strokeWidth={1.6} aria-hidden="true" /></span><span><strong>{room.label}</strong><small>{room.deviceIds.length} devices · {active} on</small></span><ChevronRight size={16} aria-hidden="true" /></button>;
  })}</div></Card>;
}

function DeviceDetails({ state, device }: { state: HomeState; device: typeof DEVICES[number] }) {
  const id = device.id;
  if (isLightZone(id)) {
    const light = state.lights[id];
    return <div className="haven-device-details"><RangeRow label="Brightness" value={light.brightness} disabled={!light.on} onChange={(value) => state.setBrightness(id, value)} /><div className="haven-quick-row">{[0.25, 0.5, 1].map((value) => <QuickButton key={value} active={light.brightness === value} disabled={!light.on} onClick={() => state.setBrightness(id, value)}>{value * 100}%</QuickButton>)}</div><p>{light.on ? "Warm white · 2700 K" : "Switched off"}</p></div>;
  }
  if (id === "climate") return <div className="haven-device-details"><p>Climate is {state.climate.on ? "active" : "resting"}.</p><div className="haven-quick-row">{[18, 20, 22, 24].map((value) => <QuickButton key={value} active={state.climate.target === value} onClick={() => state.setTarget(value)}>{value}°</QuickButton>)}</div></div>;
  if (id === "shades") return <div className="haven-device-details"><RangeRow label="Openness" value={state.shades.open} step={0.05} onChange={state.setShadesOpen} /><div className="haven-quick-row">{([[0, "Closed"], [0.5, "Half"], [1, "Open"]] as const).map(([value, label]) => <QuickButton key={label} active={state.shades.open === value} onClick={() => state.setShadesOpen(value)}>{label}</QuickButton>)}</div></div>;
  if (id === "gate") return <div className="haven-device-details"><p>Simulated access control.</p><div className="haven-quick-row"><QuickButton active={state.gate.locked} onClick={() => { if (!state.gate.locked) state.toggleDevice("gate"); }}><Lock size={13} /> Locked</QuickButton><QuickButton active={!state.gate.locked} onClick={() => { if (state.gate.locked) state.toggleDevice("gate"); }}><Unlock size={13} /> Unlocked</QuickButton></div></div>;
  if (id === "camera") return <div className="haven-device-details"><span className={`haven-status-pill ${state.camera.armed ? "live" : ""}`}><i />{state.camera.armed ? "Simulated stream · motion alerts on" : "Standby · motion alerts off"}</span><p>Simulated ESP32 relay · no live video stream.</p></div>;
  if (id === "speaker") {
    const track = TRACKS[state.speaker.track];
    return <div className="haven-device-details haven-speaker-details"><div className="haven-track-row"><button type="button" className="haven-play-button" aria-label={state.speaker.playing ? "Pause speaker" : "Play speaker"} title={state.speaker.playing ? "Pause speaker" : "Play speaker"} onClick={() => state.toggleDevice("speaker")}>{state.speaker.playing ? <Pause size={16} /> : <Play size={16} />}</button><div><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></div><div className={`haven-equalizer ${state.speaker.playing ? "playing" : ""}`} aria-hidden="true"><i /><i /><i /><i /><i /></div><button type="button" aria-label="Previous track" title="Previous track" onClick={() => state.cycleTrack(-1)}><SkipBack size={15} /></button><button type="button" aria-label="Next track" title="Next track" onClick={() => state.cycleTrack(1)}><SkipForward size={15} /></button></div><RangeRow label="Volume" value={state.speaker.volume} disabled={!state.speaker.playing} onChange={state.setVolume} /><p>Visual audio simulation · no sound is played.</p></div>;
  }
  if (id === "irrigation") return <div className="haven-device-details"><RangeRow label="Run length" min={1} max={15} step={1} value={state.irrigation.minutes} display={`${state.irrigation.minutes} min`} onChange={state.setIrrigationMinutes} /><p>{state.irrigation.on ? "Watering now" : "Idle"}</p></div>;
  if (id === "ventilation") {
    const active = deviceIsOn(state, id);
    return <div className="haven-device-details"><p>{active ? "ESP32 fan is circulating air in the living room." : "ESP32 fan is switched off."}</p><div className="haven-quick-row"><QuickButton active={active} onClick={() => state.toggleDevice(id)}><Fan size={13} /> {active ? "Running" : "Start ventilation"}</QuickButton></div><p>Local simulation · shared with Hardware</p></div>;
  }
  return null;
}

function Devices({ state }: { state: HomeState }) {
  useEffect(() => {
    if (!state.selected || window.innerWidth < 1024) return;
    document.querySelector(`[data-device="${state.selected}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [state.selected]);
  return <Card className="haven-devices-card"><div className="haven-card-heading"><div><h2>Devices</h2><p>{DEVICES.length} connected. Tap a device to fine-tune it.</p></div><span className="haven-soft-badge">{activeDeviceCount(state)} on</span></div><div className="haven-device-groups">{ROOMS.map((room) => <section className="haven-device-group" key={room.id}><h3>{room.label}<span />{room.deviceIds.length}</h3>{room.deviceIds.map((id) => {
    const device = DEVICE_BY_ID[id]; const Icon = DEVICE_ICONS[id]; const active = deviceIsOn(state, id); const expanded = state.selected === id;
    return <div className={`haven-device-row ${expanded ? "expanded" : ""}`} data-device={id} key={id}><button type="button" className="haven-device-main" onClick={() => state.selectDevice(id)}><span className={`haven-device-icon ${active ? "active" : ""}`}><Icon size={17} strokeWidth={1.6} aria-hidden="true" /></span><span><strong>{device.name}</strong><small>{deviceStatus(state, id)}</small></span></button><Switch checked={active} label={`Toggle ${device.name}`} onChange={() => state.toggleDevice(id)} /><button type="button" className="haven-device-chevron" aria-label={`${expanded ? "Close" : "Open"} ${device.name}`} title={`${expanded ? "Close" : "Open"} ${device.name}`} onClick={() => state.selectDevice(expanded ? null : id)}><ChevronRight size={15} aria-hidden="true" /></button>{expanded && <DeviceDetails state={state} device={device} />}</div>;
  })}</section>)}</div>{state.selected && <p className="haven-device-hint">Selected: {DEVICE_BY_ID[state.selected].name} · controls update the 3D scene instantly.</p>}</Card>;
}

function Energy({ state }: { state: HomeState }) {
  const summary = getEnergySummary(state);
  const maximum = Math.max(...summary.hours, 0.01);
  const total = summary.categories.reduce((sum, category) => sum + category.kwh, 0) || 1;
  const [activeHour, setActiveHour] = useState<number | null>(null);
  return <><Card className="haven-energy-card"><div className="haven-card-heading"><div><h2>Today&apos;s energy</h2><p>Simulated estimate for Meadow House.</p></div><span className="haven-soft-badge">Peak {summary.peakKw.toFixed(2)} kW</span></div><div className="haven-energy-total"><strong>{summary.todayKwh.toFixed(1)}<small>kWh</small></strong><span><i />{formatKw(summary.liveWatts)} live</span></div><div className="haven-hour-chart" aria-label="Usage by hour">{summary.hours.map((value, hour) => <button type="button" key={hour} className={`${hour === summary.currentHour ? "current" : ""} ${hour < summary.currentHour ? "past" : ""}`} style={{ height: `${Math.max(5, (value / maximum) * 100)}%` }} title={`${hourLabel(hour)} · ${value.toFixed(2)} kWh`} aria-label={`${hourLabel(hour)}: ${value.toFixed(2)} kilowatt-hours`} onMouseEnter={() => setActiveHour(hour)} onMouseLeave={() => setActiveHour(null)} onFocus={() => setActiveHour(hour)} onBlur={() => setActiveHour(null)} />)}{activeHour !== null && <span className="haven-chart-tooltip" style={{ left: `${((activeHour + 0.5) / 24) * 100}%` }}>{hourLabel(activeHour)} · {summary.hours[activeHour].toFixed(2)} kWh</span>}{[0, 6, 12, 18, 23].map((hour) => <span key={hour} style={{ left: `${(hour / 23) * 100}%` }}>{hourLabel(hour)}</span>)}</div></Card><Card className="haven-where-card"><div className="haven-card-heading"><div><h2>Where it goes</h2><p>Simulated distribution</p></div><span className="haven-soft-badge">Live</span></div><div className="haven-energy-categories">{summary.categories.map((category) => <div key={category.id}><span><i style={{ background: category.color }} />{category.label}<strong>{category.kwh.toFixed(2)} kWh</strong></span><div><i style={{ width: `${(category.kwh / total) * 100}%`, background: category.color }} /></div></div>)}</div><div className="haven-energy-cost"><span>Cost estimate today</span><strong>${summary.cost.toFixed(2)}</strong></div></Card><Card className="haven-energy-tip"><span><Leaf size={18} aria-hidden="true" /></span><div><strong>A small shift goes a long way.</strong><p>Lowering the target by 1° can save around 6% on climate energy.</p></div></Card></>;
}

export default function RightPanel({ state, onFocusRoom }: { state: HomeState; onFocusRoom: (room: ViewRoom) => void }) {
  const tabs: { id: PanelTab; label: string; Icon: typeof Sofa }[] = [
    { id: "home", label: "Home", Icon: Sofa }, { id: "devices", label: "Devices", Icon: SlidersHorizontal }, { id: "energy", label: "Energy", Icon: Zap }, { id: "hardware", label: "Hardware", Icon: Cpu },
  ];
  return <aside className="haven-right-panel" id="right-panel"><div className="haven-tabs" role="tablist" aria-label="Dashboard sections">{tabs.map(({ id, label, Icon }) => <button type="button" role="tab" id={`tab-${id}`} aria-selected={state.tab === id} aria-controls={state.tab === id ? `panel-${id}` : undefined} className={state.tab === id ? "active" : ""} key={id} onClick={() => state.setTab(id)}><Icon size={15} strokeWidth={1.7} aria-hidden="true" />{label}</button>)}</div><div className="haven-panel-scroll" role="tabpanel" id={`panel-${state.tab}`} aria-labelledby={`tab-${state.tab}`}><div className="haven-panel-enter">{state.tab === "home" && <><Moments state={state} /><Climate state={state} /><Rooms state={state} onFocusRoom={onFocusRoom} /></>}{state.tab === "devices" && <Devices state={state} />}{state.tab === "energy" && <Energy state={state} />}{state.tab === "hardware" && <HardwarePanel state={state} onFocusRoom={onFocusRoom} />}</div></div></aside>;
}
