import React from "react";
import {
  Bed,
  Camera,
  ChevronRight,
  DoorOpen,
  Droplets,
  Leaf,
  Lightbulb,
  Lock,
  Moon,
  Pause,
  Play,
  Plus,
  Minus,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sofa,
  Sprout,
  Sun,
  Thermometer,
  Unlock,
  Utensils,
  Volume2,
  Waves,
  Zap,
} from "lucide-react";
import {
  activeDeviceCount,
  deviceIsOn,
  deviceStatus,
  formatKw,
  getHavenEnergySummary,
  HAVEN_DEVICES,
  HAVEN_ROOMS,
  HAVEN_SCENES,
  HAVEN_TRACKS,
  isHavenLightZone,
} from "./havenStore";

const ROOM_ICONS = { living: Sofa, kitchen: Utensils, dining: Utensils, bedroom: Bed, garden: Sprout };
const DEVICE_ICONS = {
  living: Lightbulb,
  climate: Thermometer,
  kitchen: Lightbulb,
  speaker: Volume2,
  dining: Lightbulb,
  bedroom: Bed,
  shades: SlidersHorizontal,
  garden: Sprout,
  pool: Waves,
  irrigation: Droplets,
  gate: DoorOpen,
  camera: Camera,
};
const MOMENT_ICONS = { morning: Sun, evening: Sun, cinema: Play, away: ShieldCheck, sleep: Moon };

function Switch({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`haven-switch ${checked ? "on" : ""}`}
      onClick={onChange}
    ><span /></button>
  );
}

function QuickButton({ active = false, children, onClick, label, disabled = false }) {
  return <button type="button" className={`haven-quick ${active ? "active" : ""}`} onClick={onClick} aria-label={label || undefined} disabled={disabled}>{children}</button>;
}

function RangeRow({ label, value, min = 0, max = 1, step = 0.01, display, onChange, disabled = false }) {
  const percentage = ((value - min) / (max - min)) * 100;
  return (
    <label className="haven-range-row">
      <span><span>{label}</span><strong>{display ?? `${Math.round(value * 100)}%`}</strong></span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={label}
        style={{ "--range-fill": `${percentage}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function Card({ children, className = "" }) {
  return <section className={`haven-card ${className}`}>{children}</section>;
}

function Moments({ state, dispatch }) {
  const current = HAVEN_SCENES.find((scene) => scene.id === state.scene);
  return (
    <Card className="haven-moments-card">
      <div className="haven-card-heading"><div><h2>Moments</h2><p>{current?.note || "Your own blend. Pick a moment to reset the whole house."}</p></div></div>
      <div className="haven-moment-grid">
        {HAVEN_SCENES.map((scene) => {
          const Icon = MOMENT_ICONS[scene.id] || Sun;
          const active = state.scene === scene.id;
          return (
            <button
              type="button"
              key={scene.id}
              className={`haven-moment ${active ? "active" : ""}`}
              aria-pressed={active}
              title={scene.note}
              onClick={() => dispatch({ type: "applyScene", id: scene.id })}
            ><span><Icon size={16} strokeWidth={1.7} /></span><small>{scene.name}</small></button>
          );
        })}
      </div>
    </Card>
  );
}

function Climate({ state, dispatch }) {
  const { climate } = state;
  const progress = (climate.target - 16) / 12;
  const difference = climate.indoor - climate.target;
  const status = !climate.on ? "Climate is resting" : difference > 0.25 ? "Cooling gently" : difference < -0.25 ? "Warming gently" : "Holding steady";
  return (
    <Card className="haven-climate-card">
      <div className="haven-card-heading"><div><h2>Indoor climate</h2><p>Live from the wall thermostat.</p></div><Switch checked={climate.on} label="Toggle climate" onChange={() => dispatch({ type: "toggleDevice", id: "climate" })} /></div>
      <div className="haven-climate-body">
        <div className="haven-climate-dial" role="img" aria-label={`Target temperature ${climate.target} degrees`}>
          <svg viewBox="0 0 140 140" aria-hidden="true">
            <circle className="haven-dial-track" cx="70" cy="70" r="54" pathLength="300" transform="rotate(135 70 70)" />
            <circle className="haven-dial-value" cx="70" cy="70" r="54" pathLength="300" strokeDasharray={`${Math.max(0, progress) * 225} 300`} transform="rotate(135 70 70)" />
            {[0, 1, 2, 3, 4, 5, 6].map((tick) => <circle key={tick} className="haven-dial-tick" cx={70 + Math.cos((135 + tick * 45) * Math.PI / 180) * 54} cy={70 + Math.sin((135 + tick * 45) * Math.PI / 180) * 54} r="1.4" />)}
          </svg>
          <div><strong>{climate.target.toFixed(1)}<small>°</small></strong><span>TARGET</span></div>
        </div>
        <div className="haven-climate-copy"><strong>{status}</strong><p>The house is {climate.indoor.toFixed(1)}° indoors at {climate.humidity}% humidity.</p><div className="haven-stepper"><button type="button" aria-label="Decrease target temperature" onClick={() => dispatch({ type: "setTarget", value: climate.target - 0.5 })}><Minus size={15} /></button><span>Set {climate.target.toFixed(1)}°</span><button type="button" aria-label="Increase target temperature" onClick={() => dispatch({ type: "setTarget", value: climate.target + 0.5 })}><Plus size={15} /></button></div><small>16° — 28°</small></div>
      </div>
    </Card>
  );
}

function Rooms({ state, onFocusRoom }) {
  return (
    <Card className="haven-rooms-card">
      <div className="haven-card-heading"><div><h2>Rooms <span className="haven-soft-badge">5 spaces</span></h2><p>Tap a space to glide the camera inside.</p></div></div>
      <div className="haven-room-list">
        {HAVEN_ROOMS.map((room) => {
          const Icon = ROOM_ICONS[room.id] || Sofa;
          const active = room.deviceIds.filter((id) => deviceIsOn(state, id)).length;
          return <button type="button" key={room.id} className="haven-room-row" onClick={() => onFocusRoom(room.id)}><span className="haven-room-icon"><Icon size={17} strokeWidth={1.6} /></span><span><strong>{room.label}</strong><small>{room.deviceIds.length} devices · {active} on</small></span><ChevronRight size={16} /></button>;
        })}
      </div>
    </Card>
  );
}

function DeviceDetails({ state, dispatch, device }) {
  const id = device.id;
  if (isHavenLightZone(id)) {
    const light = state.lights[id];
    return <div className="haven-device-details"><RangeRow label="Brightness" value={light.brightness} disabled={!light.on} onChange={(value) => dispatch({ type: "setBrightness", zone: id, value })} /><div className="haven-quick-row">{[0.25, 0.5, 1].map((value) => <QuickButton key={value} active={light.brightness === value} disabled={!light.on} onClick={() => dispatch({ type: "setBrightness", zone: id, value })}>{value * 100}%</QuickButton>)}</div><p>{light.on ? "Warm white · 2700 K" : "Switched off"}</p></div>;
  }
  if (id === "climate") return <div className="haven-device-details"><p>Climate is {state.climate.on ? "active" : "resting"}.</p><div className="haven-quick-row">{[18, 20, 22, 24].map((value) => <QuickButton key={value} active={state.climate.target === value} onClick={() => dispatch({ type: "setTarget", value })}>{value}°</QuickButton>)}</div></div>;
  if (id === "shades") return <div className="haven-device-details"><RangeRow label="Openness" value={state.shades.open} step={0.05} onChange={(value) => dispatch({ type: "setShadesOpen", value })} /><div className="haven-quick-row">{[[0, "Closed"], [0.5, "Half"], [1, "Open"]].map(([value, label]) => <QuickButton key={label} active={state.shades.open === value} onClick={() => dispatch({ type: "setShadesOpen", value })}>{label}</QuickButton>)}</div></div>;
  if (id === "gate") return <div className="haven-device-details"><div className="haven-quick-row"><QuickButton active={state.gate.locked} onClick={() => dispatch({ type: "setGateLocked", locked: true })}><Lock size={13} /> Locked</QuickButton><QuickButton active={!state.gate.locked} onClick={() => dispatch({ type: "setGateLocked", locked: false })}><Unlock size={13} /> Unlocked</QuickButton></div></div>;
  if (id === "camera") return <div className="haven-device-details"><span className={`haven-status-pill ${state.camera.armed ? "live" : ""}`}><i />{state.camera.armed ? "Streaming · motion alerts on" : "Standby · motion alerts off"}</span></div>;
  if (id === "speaker") {
    const track = HAVEN_TRACKS[state.speaker.track];
    return <div className="haven-device-details haven-speaker-details"><div className="haven-track-row"><button type="button" className="haven-play-button" aria-label={state.speaker.playing ? "Pause speaker" : "Play speaker"} onClick={() => dispatch({ type: "toggleDevice", id })}>{state.speaker.playing ? <Pause size={16} /> : <Play size={16} />}</button><div><strong>{track.title}</strong><small>{track.artist} · {track.duration}</small></div><div className={`haven-equalizer ${state.speaker.playing ? "playing" : ""}`}><i /><i /><i /><i /><i /></div><button type="button" aria-label="Previous track" onClick={() => dispatch({ type: "cycleTrack", direction: -1 })}><SkipBack size={15} /></button><button type="button" aria-label="Next track" onClick={() => dispatch({ type: "cycleTrack", direction: 1 })}><SkipForward size={15} /></button></div><RangeRow label="Volume" value={state.speaker.volume} disabled={!state.speaker.playing} onChange={(value) => dispatch({ type: "setVolume", value })} /></div>;
  }
  if (id === "irrigation") return <div className="haven-device-details"><RangeRow label="Run length" min={1} max={15} step={1} value={state.irrigation.minutes} display={`${state.irrigation.minutes} min`} onChange={(value) => dispatch({ type: "setIrrigationMinutes", value })} /><p>{state.irrigation.on ? "Watering now" : "Idle"}</p></div>;
  return null;
}

function Devices({ state, dispatch }) {
  const selected = HAVEN_DEVICES.find((device) => device.id === state.selected);
  return (
    <Card className="haven-devices-card">
      <div className="haven-card-heading"><div><h2>Devices</h2><p>12 connected. Tap a device to fine-tune it.</p></div><span className="haven-soft-badge">{activeDeviceCount(state)} on</span></div>
      <div className="haven-device-groups">
        {HAVEN_ROOMS.map((room) => <section className="haven-device-group" key={room.id}><h3>{room.label}<span />{room.deviceIds.length}</h3>{room.deviceIds.map((id) => {
          const device = HAVEN_DEVICES.find((item) => item.id === id);
          const Icon = DEVICE_ICONS[id] || Lightbulb;
          const active = deviceIsOn(state, id);
          const expanded = state.selected === id;
          return <div className={`haven-device-row ${expanded ? "expanded" : ""}`} key={id}><button type="button" className="haven-device-main" onClick={() => dispatch({ type: "selectDevice", id })}><span className={`haven-device-icon ${active ? "active" : ""}`}><Icon size={17} strokeWidth={1.6} /></span><span><strong>{device.name}</strong><small>{deviceStatus(state, id)}</small></span></button><Switch checked={active} label={`Toggle ${device.name}`} onChange={() => dispatch({ type: "toggleDevice", id })} /><button type="button" className="haven-device-chevron" aria-label={`${expanded ? "Close" : "Open"} ${device.name}`} onClick={() => dispatch({ type: "selectDevice", id: expanded ? null : id })}><ChevronRight size={15} /></button>{expanded && <DeviceDetails state={state} dispatch={dispatch} device={device} />}</div>;
        })}</section>)}
      </div>
      {selected && <p className="haven-device-hint">Selected: {selected.name} · controls update the 3D scene instantly.</p>}
    </Card>
  );
}

function hourLabel(hour) {
  if (hour === 0) return "12 am";
  if (hour === 12) return "12 pm";
  return hour < 12 ? `${hour} am` : `${hour - 12} pm`;
}

function Energy({ state }) {
  const summary = getHavenEnergySummary(state);
  const maximum = Math.max(...summary.hours, 0.01);
  const total = summary.categories.reduce((sum, category) => sum + category.kwh, 0) || 1;
  return <><Card className="haven-energy-card"><div className="haven-card-heading"><div><h2>Today&apos;s energy</h2><p>Live estimate for Meadow House.</p></div><span className="haven-soft-badge">Peak {summary.peakKw.toFixed(2)} kW</span></div><div className="haven-energy-total"><strong>{summary.todayKwh.toFixed(1)}<small>kWh</small></strong><span><i />{formatKw(summary.liveWatts)} live</span></div><div className="haven-hour-chart" aria-label="Usage by hour">{summary.hours.map((value, hour) => <button type="button" key={hour} className={`${hour === summary.currentHour ? "current" : ""} ${hour < summary.currentHour ? "past" : ""}`} style={{ height: `${Math.max(5, (value / maximum) * 100)}%` }} title={`${hourLabel(hour)} · ${value.toFixed(2)} kWh`} aria-label={`${hourLabel(hour)}: ${value.toFixed(2)} kilowatt-hours`} />)}{[0, 6, 12, 18, 23].map((hour) => <span key={hour} style={{ left: `${(hour / 23) * 100}%` }}>{hourLabel(hour)}</span>)}</div></Card><Card className="haven-where-card"><div className="haven-card-heading"><div><h2>Where it goes</h2><p>Live distribution</p></div><span className="haven-soft-badge">Live</span></div><div className="haven-energy-categories">{summary.categories.map((category) => <div key={category.id}><span><i style={{ background: category.color }} />{category.label}<strong>{category.kwh.toFixed(2)} kWh</strong></span><div><i style={{ width: `${(category.kwh / total) * 100}%`, background: category.color }} /></div></div>)}</div><div className="haven-energy-cost"><span>Cost estimate today</span><strong>${summary.cost.toFixed(2)}</strong></div></Card><Card className="haven-energy-tip"><span><Leaf size={18} /></span><div><strong>A small shift goes a long way.</strong><p>Lowering the target by 1° can save around 6% on climate energy.</p></div></Card></>;
}

export default function HavenRightPanel({ state, dispatch, onFocusRoom }) {
  const tabs = [
    { id: "home", label: "Home", Icon: Sofa },
    { id: "devices", label: "Devices", Icon: SlidersHorizontal },
    { id: "energy", label: "Energy", Icon: Zap },
  ];
  return <aside className="haven-right-panel" id="right-panel"><div className="haven-tabs" role="tablist" aria-label="Dashboard sections">{tabs.map(({ id, label, Icon }) => <button type="button" role="tab" id={`tab-${id}`} aria-selected={state.tab === id} aria-controls={`panel-${id}`} className={state.tab === id ? "active" : ""} key={id} onClick={() => dispatch({ type: "setTab", tab: id })}><Icon size={15} strokeWidth={1.7} />{label}</button>)}</div><div className="haven-panel-scroll" role="tabpanel" id={`panel-${state.tab}`} aria-labelledby={`tab-${state.tab}`}><div className="haven-panel-enter">{state.tab === "home" && <><Moments state={state} dispatch={dispatch} /><Climate state={state} dispatch={dispatch} /><Rooms state={state} onFocusRoom={onFocusRoom} /></>}{state.tab === "devices" && <Devices state={state} dispatch={dispatch} />}{state.tab === "energy" && <Energy state={state} />}</div></div></aside>;
}
