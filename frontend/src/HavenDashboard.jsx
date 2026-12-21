import React, { useCallback, useEffect, useReducer, useRef, useState } from "react";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif";
import {
  House,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  RotateCw,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import HavenScene from "./HavenScene";
import HavenRightPanel from "./HavenRightPanel";
import {
  activeDeviceCount,
  createHavenInitialState,
  deviceIsOn,
  deviceStatus,
  HAVEN_DEVICES,
  havenReducer,
} from "./havenStore";
import "./haven.css";

const TIME_OPTIONS = [
  { id: "day", label: "Day", Icon: Sun },
  { id: "dusk", label: "Dusk", Icon: Sun },
  { id: "night", label: "Night", Icon: Moon },
];
const WEATHER = {
  day: { temperature: 24, label: "Sunny", greeting: "Good morning" },
  dusk: { temperature: 18, label: "Golden hour", greeting: "Good evening" },
  night: { temperature: 12, label: "Clear sky", greeting: "Good night" },
};

function HavenHeader({ state, dispatch, onOpenSmartHome }) {
  const weather = WEATHER[state.time];
  const WeatherIcon = state.time === "night" ? Moon : Sun;
  const nextTime = state.time === "day" ? "dusk" : state.time === "dusk" ? "night" : "day";
  return <header className="haven-header"><a className="haven-brand" href="#haven-scene-card" aria-label="Haven home"><span className="haven-brand-mark"><House size={21} strokeWidth={1.6} /></span><span>haven</span></a><div className="haven-location"><strong>Meadow House</strong><span><MapPin size={12} /> Palo Alto, California</span></div><div className="haven-header-spacer" /><button type="button" className="haven-weather" onClick={() => dispatch({ type: "setTime", time: nextTime })} title="Change the time of day"><span><WeatherIcon size={16} /></span><strong>{weather.temperature}°</strong><small>{weather.label}</small></button><div className="haven-user"><div><strong>Alex Morgan</strong><span>Homeowner</span></div><span className="haven-avatar">AM</span></div><button type="button" className="haven-api-link" onClick={onOpenSmartHome} title="Open the Smart Home application with API commands"><SlidersHorizontal size={15} /><span>Smart Home</span><small>API</small></button></header>;
}

function TimeToggle({ state, dispatch }) {
  return <div className="haven-time-toggle" role="group" aria-label="Time of day">{TIME_OPTIONS.map(({ id, label, Icon }) => <button type="button" key={id} className={state.time === id ? "active" : ""} aria-pressed={state.time === id} onClick={() => dispatch({ type: "setTime", time: id })}><Icon size={14} strokeWidth={1.7} /><span>{label}</span></button>)}</div>;
}

function SceneToolbar({ state, dispatch, supportsFullscreen, fullscreen, onFullscreen }) {
  return <div className="haven-scene-toolbar"><button type="button" className={state.autoRotate ? "active" : ""} aria-label="Toggle auto orbit" aria-pressed={state.autoRotate} title="Auto orbit" onClick={() => dispatch({ type: "toggleAutoRotate" })}><RotateCw size={16} /></button><button type="button" aria-label="Back to overview" title="Back to overview" onClick={() => dispatch({ type: "focusRoom", room: "home" })}><House size={16} /></button><button type="button" className={state.showHotspots ? "active" : ""} aria-label="Toggle equipment pins" aria-pressed={state.showHotspots} title="Equipment pins" onClick={() => dispatch({ type: "toggleHotspots" })}><MapPin size={16} /></button>{supportsFullscreen && <button type="button" aria-label={fullscreen ? "Exit full screen" : "Enter full screen"} title={fullscreen ? "Exit full screen" : "Full screen"} onClick={onFullscreen}>{fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>}</div>;
}

function SelectedDock({ state, dispatch }) {
  const device = HAVEN_DEVICES.find((item) => item.id === state.selected);
  if (!device) return null;
  return <div className="haven-selected-dock"><button type="button" onClick={() => dispatch({ type: "setTab", tab: "devices" })}><span>{device.name}</span><small>{deviceStatus(state, device.id)}</small></button><button type="button" role="switch" aria-checked={deviceIsOn(state, device.id)} aria-label={`Toggle ${device.name}`} className={`haven-dock-switch ${deviceIsOn(state, device.id) ? "on" : ""}`} onClick={() => dispatch({ type: "toggleDevice", id: device.id })}><span /></button><button type="button" className="haven-dock-close" aria-label="Close device details" onClick={() => dispatch({ type: "selectDevice", id: null })}><X size={14} /></button></div>;
}

export default function HavenDashboard({ onOpenSmartHome }) {
  const [state, dispatch] = useReducer(havenReducer, undefined, createHavenInitialState);
  const sceneRef = useRef(null);
  const [supportsFullscreen, setSupportsFullscreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const weather = WEATHER[state.time];

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#f0eee8");
    const timer = window.setInterval(() => dispatch({ type: "tickIndoor" }), 2500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setSupportsFullscreen(Boolean(document.fullscreenEnabled && sceneRef.current?.requestFullscreen));
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const focusRoom = useCallback((room) => {
    dispatch({ type: "focusRoom", room });
    if (window.innerWidth < 1100) document.getElementById("haven-scene-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const selectDevice = useCallback((id) => dispatch({ type: "selectDevice", id }), []);
  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await sceneRef.current?.requestFullscreen();
    } catch {
      setFullscreen(false);
    }
  }, []);

  return <div className="haven-app"><HavenHeader state={state} dispatch={dispatch} onOpenSmartHome={onOpenSmartHome} /><main className="haven-main"><section ref={sceneRef} id="haven-scene-card" className={`haven-scene-card haven-time-${state.time}`} aria-label="Interactive 3D model of Meadow House"><div className={`haven-sky haven-sky-${state.time}`} aria-hidden="true"><div className="haven-sun-orb" /><div className="haven-cloud haven-cloud-a" /><div className="haven-cloud haven-cloud-b" />{state.time === "night" && Array.from({ length: 28 }, (_, index) => <i key={index} style={{ left: `${(index * 37) % 100}%`, top: `${(index * 19) % 62}%`, animationDelay: `${index * 0.17}s` }} />)}</div><HavenScene state={state} view={state.view} onSelectDevice={selectDevice} onFocusRoom={focusRoom} /><div className="haven-scene-shade" aria-hidden="true" /><div className="haven-scene-content"><div className="haven-scene-heading"><p>{weather.greeting} · Meadow House</p><h1>A calmer kind<br /><em>of home.</em></h1><span>Everything is just as it should be. Choose a<br className="haven-desktop-break" /> moment, or step inside and make it yours.</span></div><TimeToggle state={state} dispatch={dispatch} /><div className="haven-scene-bottom"><div className="haven-scene-status">{state.selected ? <SelectedDock state={state} dispatch={dispatch} /> : <><span className="haven-moment-status"><i />{weather.label} · {activeDeviceCount(state)} active</span><small>Drag to orbit · Click a room to step in</small></>}</div><SceneToolbar state={state} dispatch={dispatch} supportsFullscreen={supportsFullscreen} fullscreen={fullscreen} onFullscreen={toggleFullscreen} /></div></div></section><HavenRightPanel state={state} dispatch={dispatch} onFocusRoom={focusRoom} /></main><div className="haven-demo-note">Haven concept · local interactive demo <button type="button" onClick={onOpenSmartHome}>Open Smart Home API →</button></div></div>;
}
