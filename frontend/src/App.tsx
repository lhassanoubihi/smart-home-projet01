import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { House, MapPin, SlidersHorizontal, Sun, Sunset, Moon } from "lucide-react";
import SceneCard from "./components/SceneCard";
import RightPanel from "./components/RightPanel";
import HavenLogin from "./components/HavenLogin";
import HavenChat from "./components/HavenChat";
import {
  clearHavenSession,
  fetchHavenMe,
  getHavenSession,
  logoutHaven,
  HavenApiError,
  type HavenSession,
} from "./havenApi";
import { WEATHER, useHome, type ViewRoom } from "./store";

const LegacyApp = lazy(() => import("./legacyApp"));

type AppView = "haven" | "haven-login" | "legacy";

function readView(): AppView {
  if (typeof window === "undefined") return "haven";
  const view = new URLSearchParams(window.location.search).get("view");
  if (view === "legacy") return "legacy";
  if (view === "haven-login" || view === "auth") return "haven-login";
  return "haven";
}

interface HeaderProps {
  session: HavenSession | null;
  onOpenSmartHome: () => void;
  onOpenLegacy: () => void;
}

function Header({ session, onOpenSmartHome, onOpenLegacy }: HeaderProps) {
  const state = useHome();
  const weather = WEATHER[state.time];
  const WeatherIcon = state.time === "night" ? Moon : state.time === "dusk" ? Sunset : Sun;
  const nextTime = state.time === "day" ? "dusk" : state.time === "dusk" ? "night" : "day";
  const username = session?.username || "Alex Morgan";
  const initials = session ? username.slice(0, 2).toUpperCase() : "AM";
  return (
    <header className="haven-header">
      <a className="haven-brand" href="#scene-card" aria-label="Haven home"><span className="haven-brand-mark"><House size={21} strokeWidth={1.6} aria-hidden="true" /></span><span>haven</span></a>
      <div className="haven-location"><strong>Meadow House</strong><span><MapPin size={12} aria-hidden="true" /> Palo Alto, California</span></div>
      <div className="haven-header-spacer" />
      <button type="button" className="haven-weather" onClick={() => state.setTime(nextTime)} title="Change the time of day"><span><WeatherIcon size={16} aria-hidden="true" /></span><strong>{weather.temperature}°</strong><small>{weather.label}</small></button>
      <div className="haven-user"><div><strong>{username}</strong><span>{session ? "Haven admin · API" : "Homeowner · local demo"}</span></div><span className="haven-avatar">{initials}</span></div>
      <button type="button" className="haven-legacy-switch" onClick={onOpenLegacy} title="Open the separate legacy Smart Home interface">Legacy</button>
      <button type="button" className="haven-api-link" onClick={onOpenSmartHome} title="Open Haven's own Smart Home API login"><SlidersHorizontal size={15} aria-hidden="true" /><span>Smart Home</span><small>API</small></button>
    </header>
  );
}

export default function App() {
  const state = useHome();
  const [view, setView] = useState<AppView>(readView);
  const [session, setSession] = useState<HavenSession | null>(() => getHavenSession());

  useEffect(() => {
    const url = new URL(window.location.href);
    if (view === "legacy") url.searchParams.set("view", "legacy");
    else if (view === "haven-login") url.searchParams.set("view", "haven-login");
    else url.searchParams.delete("view");
    window.history.replaceState({}, "", url);
  }, [view]);

  useEffect(() => {
    const onPopState = () => setView(readView());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Validate a remembered Haven token without ever reading the legacy session.
  useEffect(() => {
    const token = getHavenSession()?.token;
    if (!token) return;
    let cancelled = false;
    fetchHavenMe(token).then((fresh) => {
      if (cancelled) return;
      setSession((current) => current?.token === token ? { ...current, ...fresh, token } : current);
    }).catch((cause) => {
      if (cancelled || !(cause instanceof HavenApiError) || cause.status !== 401) return;
      clearHavenSession();
      setSession(null);
      setView("haven-login");
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => useHome.getState().tickIndoor(), 2500);
    const hardwareTimer = window.setInterval(() => useHome.getState().tickHardware(), 5000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(hardwareTimer);
    };
  }, []);

  const focusRoom = useCallback((room: ViewRoom) => { useHome.getState().focusRoom(room); }, []);
  const openHavenLogin = useCallback(() => setView("haven-login"), []);
  const openLegacy = useCallback(() => setView("legacy"), []);
  const openHaven = useCallback(() => setView("haven"), []);
  const logout = useCallback(() => {
    const token = session?.token;
    clearHavenSession();
    setSession(null);
    setView("haven-login");
    if (token) void logoutHaven(token).catch(() => undefined);
  }, [session?.token]);

  if (view === "legacy") {
    return <Suspense fallback={<div className="haven-legacy-loading" role="status">Opening Smart Home…</div>}><LegacyApp onOpenHaven={openHaven} /></Suspense>;
  }
  if (view === "haven-login") {
    return <HavenLogin session={session} onAuthenticated={(next) => { setSession(next); setView("haven"); }} onOpenHaven={openHaven} onOpenLegacy={openLegacy} onLogout={logout} />;
  }

  return (
    <div className="haven-app">
      <Header session={session} onOpenSmartHome={openHavenLogin} onOpenLegacy={openLegacy} />
      <main className="haven-main"><SceneCard state={state} onFocusRoom={focusRoom} /><RightPanel state={state} onFocusRoom={focusRoom} /></main>
      <HavenChat session={session} onSessionExpired={logout} />
      <div className="haven-demo-note">Haven concept · {session ? "authenticated Haven API" : "local interactive demo"}<button type="button" onClick={openHavenLogin}>Haven Smart Home API →</button></div>
    </div>
  );
}
