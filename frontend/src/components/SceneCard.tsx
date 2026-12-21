import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Bed, Camera, Cpu, DoorOpen, Droplets, Fan, House, Lightbulb, MapPin, Maximize2, Minimize2, Moon, RotateCw, Ruler, SlidersHorizontal, Sprout, Sun, Sunset, Thermometer, Volume2, Waves, Wind, X } from "lucide-react";
import SceneCanvas, { detectWebGL } from "../scene/SceneCanvas";
import { registerPin } from "../scene/hotspotBus";
import { ESP32_SENSORS, getEsp32SensorState } from "../esp32Sensors.js";
import { HAVEN_DEVICE_LINK_COUNT, HAVEN_TOTAL_WIRE_COUNT } from "../havenNetwork";
import { SENSOR_ROOM_MAP } from "../scene/layout";
import { DEVICES, DEVICE_BY_ID, deviceIsOn, deviceStatus, TIME_OPTIONS, WEATHER, type DeviceId, type HomeState, type TimeOfDay, type ViewRoom } from "../store";

const PIN_ICONS: Record<DeviceId, typeof Lightbulb> = {
  living: Lightbulb, climate: Thermometer, kitchen: Lightbulb, speaker: Volume2, dining: Lightbulb,
  bedroom: Bed, shades: SlidersHorizontal, garden: Sprout, pool: Waves, irrigation: Droplets, gate: DoorOpen, camera: Camera, ventilation: Fan,
};

const SENSOR_PIN_ICONS: Record<string, typeof Lightbulb> = {
  dht: Thermometer, ldr: Sun, pir: Activity, sr04: Ruler,
  mq2: Wind, soil: Droplets, pm25: Waves, contact: DoorOpen,
};

function SkyBackdrop({ time }: { time: TimeOfDay }) {
  return <div className="haven-sky" aria-hidden="true">
    {TIME_OPTIONS.map(({ id }) => <div key={id} className={`haven-sky-layer haven-sky-${id} ${time === id ? "active" : ""}`} />)}
    <div className="haven-sun-orb" /><div className="haven-cloud haven-cloud-a" /><div className="haven-cloud haven-cloud-b" />
    {time === "night" && Array.from({ length: 34 }, (_, index) => <i key={index} style={{ left: `${(index * 37) % 100}%`, top: `${(index * 19) % 62}%`, animationDelay: `${index * 0.17}s` }} />)}
  </div>;
}

function ScenePins({ state, onFocusRoom }: { state: HomeState; onFocusRoom: (room: ViewRoom) => void }) {
  if (!state.showHotspots) return null;
  const measurements = state.hardware.snapshot.measurements;
  const online = state.hardware.snapshot.device.online === true;
  return <div className="haven-scene-pins" data-scene-icons aria-label="Equipment, ESP32 sensor and controller shortcuts">{DEVICES.map((device) => {
    const active = deviceIsOn(state, device.id);
    const Icon = PIN_ICONS[device.id];
    return <span className="haven-pin-anchor" key={device.id} ref={(element) => { registerPin(device.id, element); }}><button type="button" data-device-pin={device.id} className={`haven-scene-pin ${active ? "active" : ""} ${state.selected === device.id ? "selected" : ""}`} aria-label={`Open ${device.name}`} aria-pressed={state.selected === device.id} title={device.name} onClick={() => state.selectDevice(device.id)}><Icon size={14} strokeWidth={1.8} aria-hidden="true" /><span className="haven-pin-label">{device.name}</span></button></span>;
  })}{ESP32_SENSORS.map((sensor) => {
    const sensorState = getEsp32SensorState(sensor, measurements, { online });
    const Icon = SENSOR_PIN_ICONS[sensor.id] || Lightbulb;
    const room = SENSOR_ROOM_MAP[sensor.roomId] || "home";
    return <span className="haven-pin-anchor haven-sensor-pin-anchor" key={sensor.id} ref={(element) => { registerPin(sensor.id, element); }}><button type="button" data-sensor-pin={sensor.id} className={`haven-scene-pin haven-sensor-pin ${sensorState.active ? "active" : ""} ${state.selectedSensor === sensor.id ? "selected" : ""}`} aria-label={`Open ${sensor.measurementLabel} sensor in ${sensor.roomLabel}`} aria-pressed={state.selectedSensor === sensor.id} title={`${sensor.measurementLabel} · ${sensorState.value}`} onClick={() => { state.selectSensor(sensor.id); onFocusRoom(room); }}><Icon size={12} strokeWidth={1.8} aria-hidden="true" /><span className="haven-pin-label"><strong>{sensor.measurementLabel}</strong><small>{sensorState.value} · {sensor.roomLabel}</small></span></button></span>;
  })}<span className="haven-pin-anchor haven-sensor-pin-anchor" ref={(element) => { registerPin("esp32-controller", element); }}><button type="button" data-sensor-pin="esp32-controller" className="haven-scene-pin haven-sensor-pin haven-controller-pin active" aria-label={`Open ESP32 controller, 8 modules, ${HAVEN_DEVICE_LINK_COUNT} equipment links and ${HAVEN_TOTAL_WIRE_COUNT} wires`} aria-pressed={false} title={`ESP32 DevKit v1 · 8 modules · ${HAVEN_DEVICE_LINK_COUNT} equipment links · ${HAVEN_TOTAL_WIRE_COUNT} wires`} onClick={() => state.setTab("hardware")}><Cpu size={13} strokeWidth={1.8} aria-hidden="true" /><span className="haven-pin-label"><strong>ESP32 DevKit v1</strong><small>{online ? "En ligne" : "Hors ligne"} · {HAVEN_TOTAL_WIRE_COUNT} connexions</small></span></button></span></div>;
}

function TimeToggle({ state }: { state: HomeState }) {
  return <div className="haven-time-toggle" role="group" aria-label="Time of day">{TIME_OPTIONS.map(({ id, label }) => {
    const Icon = id === "night" ? Moon : id === "dusk" ? Sunset : Sun;
    return <button type="button" key={id} className={state.time === id ? "active" : ""} aria-pressed={state.time === id} title={`${label} sky`} onClick={() => state.setTime(id)}><Icon size={14} strokeWidth={1.7} aria-hidden="true" /><span>{label}</span></button>;
  })}</div>;
}

function SelectedDock({ state }: { state: HomeState }) {
  const device = state.selected ? DEVICE_BY_ID[state.selected] : null;
  if (!device) return null;
  return <div className="haven-selected-dock"><button type="button" onClick={() => { state.setTab("devices"); if (window.innerWidth < 1024) document.getElementById("right-panel")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><span>{device.name}</span><small>{deviceStatus(state, device.id)}</small></button><button type="button" role="switch" aria-checked={deviceIsOn(state, device.id)} aria-label={`Toggle ${device.name}`} className={`haven-dock-switch ${deviceIsOn(state, device.id) ? "on" : ""}`} onClick={() => state.toggleDevice(device.id)}><span /></button><button type="button" className="haven-dock-close" aria-label="Close device details" title="Close device details" onClick={() => state.selectDevice(null)}><X size={14} aria-hidden="true" /></button></div>;
}

function SceneToolbar({ state, supportsFullscreen, fullscreen, onFullscreen, onFocusRoom }: { state: HomeState; supportsFullscreen: boolean; fullscreen: boolean; onFullscreen: () => void; onFocusRoom: (room: ViewRoom) => void }) {
  return <div className="haven-scene-toolbar"><button type="button" className={state.autoRotate ? "active" : ""} aria-label="Toggle auto orbit" aria-pressed={state.autoRotate} title="Auto orbit" onClick={state.toggleAutoRotate}><RotateCw size={16} aria-hidden="true" /></button><button type="button" aria-label="Back to overview" title="Back to overview" onClick={() => onFocusRoom("home")}><House size={16} aria-hidden="true" /></button><button type="button" className={state.showHotspots ? "active" : ""} aria-label={state.showHotspots ? "Hide equipment icons" : "Show equipment icons"} aria-pressed={state.showHotspots} title={state.showHotspots ? "Hide equipment icons" : "Show equipment icons"} onClick={state.toggleHotspots}><MapPin size={16} aria-hidden="true" /></button>{supportsFullscreen && <button type="button" aria-label={fullscreen ? "Exit full screen" : "Enter full screen"} title={fullscreen ? "Exit full screen" : "Full screen"} onClick={onFullscreen}>{fullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}</button>}</div>;
}

export default function SceneCard({ state, onFocusRoom }: { state: HomeState; onFocusRoom: (room: ViewRoom) => void }) {
  const sceneRef = useRef<HTMLElement>(null);
  const [supportsFullscreen, setSupportsFullscreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [webglSupported, setWebglSupported] = useState<boolean | null>(null);
  const weather = WEATHER[state.time];
  useEffect(() => { setWebglSupported(detectWebGL()); }, []);
  useEffect(() => {
    setSupportsFullscreen(Boolean(document.fullscreenEnabled && sceneRef.current?.requestFullscreen));
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (sceneRef.current) await sceneRef.current.requestFullscreen();
      else setSupportsFullscreen(false);
    } catch { setSupportsFullscreen(false); }
  }, []);
  const focusRoom = useCallback((room: ViewRoom) => {
    onFocusRoom(room);
    if (window.innerWidth < 1024) document.getElementById("scene-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [onFocusRoom]);
  return <section ref={sceneRef} id="scene-card" className={`haven-scene-card haven-time-${state.time}`} aria-label="Interactive 3D model of Meadow House"><SkyBackdrop time={state.time} /><div className="haven-scene-canvas"><SceneCanvas onFocusRoom={focusRoom} webglSupported={webglSupported} /></div>{webglSupported && <ScenePins state={state} onFocusRoom={focusRoom} />}<div className="haven-scene-shade" aria-hidden="true" /><div className="haven-scene-content"><div className="haven-scene-heading"><p>{weather.greeting} · Meadow House</p><h1>A calmer kind<br /><em>of home.</em></h1><span>Everything is just as it should be. Choose a<br className="haven-desktop-break" /> moment, or step inside and make it yours.</span></div><TimeToggle state={state} /><div className="haven-scene-bottom"><div className="haven-scene-status">{state.selected ? <SelectedDock state={state} /> : <><span className="haven-moment-status"><i />{weather.label} · {DEVICES.filter((device) => deviceIsOn(state, device.id)).length} active</span><small>Drag to orbit · Click a room to step in</small></>}</div><SceneToolbar state={state} supportsFullscreen={supportsFullscreen} fullscreen={fullscreen} onFullscreen={toggleFullscreen} onFocusRoom={focusRoom} /></div></div></section>;
}
